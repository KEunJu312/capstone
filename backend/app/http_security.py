"""Bound request bodies before parsing and reject cross-origin browser writes."""
import asyncio
import os
import uuid
import re
from fastapi import HTTPException, Request
from starlette.datastructures import UploadFile
from starlette.responses import JSONResponse
from app.docs_execution import docs_execution_enabled, TEST_API_ORIGIN

JSON_LIMIT = 1024 * 1024
UPLOAD_LIMIT = 6 * 1024 * 1024
BODY_TIMEOUT = 30


async def validate_request_text(request: Request):
    """Reject unrepresentable text before DB/provider calls; never inspect file bytes."""
    form = None
    try:
        values = [request.path_params, list(request.query_params.multi_items())]
        content_type = request.headers.get('content-type', '').split(';', 1)[0].strip().lower()
        if content_type in ('multipart/form-data', 'application/x-www-form-urlencoded'):
            form = await request.form()
            values.append(list(form.multi_items()))
        elif content_type == 'application/json' or content_type.endswith('+json') or not content_type:
            if await request.body():
                try:
                    values.append(await request.json())
                except (ValueError, UnicodeError, RecursionError):
                    raise HTTPException(422, '입력 형식을 확인해 주세요.') from None
        while values:
            value = values.pop()
            if isinstance(value, UploadFile):
                values.append(value.filename)
            elif isinstance(value, str):
                if any((ord(c) < 32 and c not in '\n\r\t') or ord(c) == 127 or 0xD800 <= ord(c) <= 0xDFFF for c in value):
                    raise HTTPException(422, '입력에 지원하지 않는 문자가 있습니다.')
            elif isinstance(value, dict):
                values.extend(value.items())
            elif isinstance(value, (list, tuple)):
                values.extend(value)
        yield
    finally:
        if form is not None:
            await form.close()


class SecurityBoundary:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        headers = scope.get('headers', [])
        values = dict(headers)
        production = os.getenv('APP_ENV') == 'production'

        async def secure_send(message):
            if message['type'] == 'http.response.start':
                extra = {b'x-content-type-options': b'nosniff', b'x-frame-options': b'DENY',
                         b'referrer-policy': b'strict-origin-when-cross-origin'}
                if production:
                    extra[b'content-security-policy'] = b"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
                    extra[b'strict-transport-security'] = b'max-age=15552000'
                    nonce = scope.get('state', {}).get('swagger_nonce')
                    if nonce and scope.get('path') == '/docs' and message['status'] == 200:
                        from app.protected_docs import SWAGGER_ASSETS
                        extra[b'content-security-policy'] = (
                            f"default-src 'none'; script-src 'nonce-{nonce}' {SWAGGER_ASSETS}/swagger-ui-bundle.js; "
                            f"style-src 'unsafe-inline' {SWAGGER_ASSETS}/swagger-ui.css; "
                            "connect-src 'self'; img-src 'self' data:; font-src 'self'; "
                            "frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
                        ).encode()

                message = {**message, 'headers': [(k,v) for k,v in message.get('headers', []) if k.lower() not in extra] + list(extra.items())}
            await send(message)

        async def reject(status, message):
            await JSONResponse({'success':False, 'status':status, 'message':message,
                                'request_id':scope.get('state', {}).get('request_id') or uuid.uuid4().hex}, status_code=status,
                               headers={'Cache-Control':'no-store'})(scope, receive, secure_send)

        if scope['method'] in ('POST', 'PUT', 'PATCH', 'DELETE') and b'origin' in values:
            allowed = {os.getenv('FRONTEND_URL', 'http://localhost:3000').rstrip('/')}
            if docs_execution_enabled():
                allowed.add(TEST_API_ORIGIN)
            if not production:
                allowed.update(('http://localhost:3000', 'http://127.0.0.1:3000', 'http://127.0.0.1:3101', 'capacitor://localhost', 'http://localhost'))
            if values[b'origin'].decode('latin1') not in allowed:
                return await reject(403, '허용되지 않은 사이트의 요청입니다.')

        lengths = [v for k,v in headers if k.lower() == b'content-length']
        limit = UPLOAD_LIMIT if values.get(b'content-type', b'').lower().startswith(b'multipart/form-data') else JSON_LIMIT
        if limit == UPLOAD_LIMIT and scope['method'] in ('POST', 'PUT') and re.fullmatch(r'/volunteers/\d+/certifications', scope.get('path', '')):
            limit = 11 * 1024 * 1024
        if lengths:
            if len(lengths) != 1 or not lengths[0].isdigit():
                return await reject(400, '잘못된 요청 길이입니다.')
            if len(lengths[0]) > 12 or int(lengths[0]) > limit:
                return await reject(413, '요청 크기가 허용 범위를 초과했습니다.')
        # Count streamed bodies too; Content-Length is never trusted as the only check.
        body = bytearray()
        try:
            async with asyncio.timeout(BODY_TIMEOUT):
                while True:
                    message = await receive()
                    if message['type'] == 'http.disconnect':
                        return
                    chunk = message.get('body', b'')
                    if len(body) + len(chunk) > limit:
                        return await reject(413, '요청 크기가 허용 범위를 초과했습니다.')
                    body.extend(chunk)
                    if not message.get('more_body', False):
                        break
        except TimeoutError:
            return await reject(408, '요청 전송 시간이 초과됐습니다.')
        if lengths and len(body) != int(lengths[0]):
            return await reject(400, '요청 길이가 일치하지 않습니다.')
        consumed = False
        async def replay():
            nonlocal consumed
            if not consumed:
                consumed = True
                return {'type':'http.request', 'body':bytes(body), 'more_body':False}
            return await receive()
        await self.app(scope, replay, secure_send)
