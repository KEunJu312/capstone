"""Host-only HttpOnly browser sessions; native clients may still use Bearer tokens."""
import json
import os
import secrets
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

MARKER = "cookie-session"
TOKEN_PATHS = {"/auth/login", "/auth/social/exchange", "/auth/social/session", "/auth/social/signup", "/account/admin-region"}


def cookie_name():
    from app.test_api_docs import test_docs_enabled
    if test_docs_enabled():
        return "__Host-moyeoyong-test-session"
    return "__Host-moyeoyong-session" if os.getenv("APP_ENV") == "production" else "moyeoyong-session"


class BrowserSessionMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request = Request(scope)
        browser = request.headers.get("x-browser-session") == "1"
        has_cookie = cookie_name() in request.cookies
        unsafe = request.method not in ("GET", "HEAD", "OPTIONS")
        allowed = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
        from app.test_api_docs import test_docs_enabled, TEST_API
        allowed_origins = {allowed}
        if test_docs_enabled():
            allowed_origins.add(TEST_API)
        # Exact Origin is mandatory even when the browser supplies no Origin at all.
        if unsafe and (browser or has_cookie) and request.headers.get("origin") not in allowed_origins:
            return await JSONResponse({"detail": "허용되지 않은 사이트의 요청입니다."}, status_code=403)(scope, receive, send)
        capture = (browser or has_cookie) and request.url.path.rstrip("/") in TOKEN_PATHS
        start, chunks = None, []

        async def session_send(message):
            nonlocal start
            if message["type"] == "http.response.start":
                start = message
                if not capture:
                    headers = list(message.get("headers", []))
                    if has_cookie or browser:
                        headers = [(k,v) for k,v in headers if k.lower() != b"cache-control"]
                        headers.append((b"cache-control", b"private, no-store"))
                    if request.url.path.rstrip("/") == "/auth/logout" and message["status"] in (204, 401):
                        response = Response()
                        response.delete_cookie(cookie_name(), path="/", secure=os.getenv("APP_ENV") == "production", httponly=True, samesite="lax")
                        headers.extend((k,v) for k,v in response.raw_headers if k == b"set-cookie")
                    await send({**message, "headers": headers})
            elif capture and message["type"] == "http.response.body":
                chunks.append(message.get("body", b""))
                if not message.get("more_body", False):
                    body = b"".join(chunks)
                    headers = [(k,v) for k,v in start["headers"] if k.lower() not in (b"content-length", b"cache-control")]
                    if 200 <= start["status"] < 300:
                        data = json.loads(body)
                        token = data.get("access_token")
                        if token:
                            response = Response()
                            response.set_cookie(cookie_name(), token, max_age=86400, path="/", httponly=True,
                                secure=os.getenv("APP_ENV") == "production", samesite="lax")
                            headers.extend((k,v) for k,v in response.raw_headers if k == b"set-cookie")
                            data["access_token"] = MARKER + "." + secrets.token_hex(16)
                            data["token_type"] = "cookie"
                            body = json.dumps(data, ensure_ascii=False).encode()
                    headers.extend([(b"cache-control", b"private, no-store"), (b"content-length", str(len(body)).encode())])
                    await send({**start, "headers": headers})
                    await send({"type": "http.response.body", "body": body})
            else:
                await send(message)
        await self.app(scope, receive, session_send)

