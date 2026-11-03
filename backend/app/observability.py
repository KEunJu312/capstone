"""ASGI response contracts and bounded, per-process request metrics."""
import json
import logging
import time
import uuid
import traceback
import os
from collections import Counter
from threading import Lock
from fastapi import Depends
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse
from app.dependencies import get_current_admin

logger = logging.getLogger('app.requests')
logger.setLevel(logging.DEBUG if os.getenv("API_LOG_LEVEL", "INFO").upper() == "DEBUG" else logging.INFO)
if not logger.handlers:
    logger.addHandler(logging.StreamHandler())
logger.propagate = False


class APIMiddleware:
    def __init__(self, app, counts, lock, buffer, schema):
        self.app, self.counts, self.lock = app, counts, lock
        self.buffer, self.schema = buffer, schema
        self.templates = None

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        started, request_id = time.perf_counter(), uuid.uuid4().hex
        scope.setdefault('state', {})['request_id'] = request_id
        envelope = dict(scope.get('headers', [])).get(b'x-api-envelope') == b'1'
        status = 500
        pending = None
        response_started = False
        chunks = []
        async def emit(message):
            nonlocal status, pending, response_started
            if message['type'] == 'http.response.start':
                status = message['status']
                headers = list(message.get('headers', [])) + [(b'x-request-id', request_id.encode()), (b'x-content-type-options', b'nosniff')]
                message = {**message, 'headers': headers}
                if not scope['path'].startswith('/uploads/'):
                    headers = [(k, v) for k, v in headers if k.lower() != b'cache-control']
                    headers.append((b'cache-control', b'no-store'))
                    message = {**message, 'headers': headers}
                content_type = dict(headers).get(b'content-type', b'')
                if status >= 400 or (envelope and not scope.get('state', {}).get('raw_openapi') and status != 204 and b'application/json' in content_type):
                    pending = message
                    return
            elif message['type'] == 'http.response.body' and pending:
                chunks.append(message.get('body', b''))
                if message.get('more_body', False):
                    return
                try:
                    data = json.loads(b''.join(chunks))
                except (ValueError, UnicodeDecodeError):
                    data = {'message': '요청을 처리할 수 없습니다.'}
                body = {'success': status < 400, 'status': status, 'request_id': request_id}
                if status < 400:
                    body['data'] = data
                else:
                    body.update(data if isinstance(data, dict) else {'message': '요청 처리 실패'})
                    body.update(success=False, status=status, request_id=request_id)
                    body.setdefault('message', '요청 처리 실패')
                encoded = json.dumps(body, ensure_ascii=False).encode()
                pending['headers'] = [(k,v) for k,v in pending['headers'] if k.lower() not in (b'content-length', b'content-type')] + [(b'content-length', str(len(encoded)).encode()), (b'content-type', b'application/json')]
                response_started = True
                await send(pending)
                await send({'type':'http.response.body', 'body': encoded})
                pending = None
                return
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)
        try:
            await self.app(scope, receive, emit)
        except Exception as exc:
            logger.error(json.dumps({'event':'request_exception', 'request_id':request_id,
                                     'error_type':type(exc).__name__,
                                     'frames':[{'file':f.filename.rsplit('/', 1)[-1], 'line':f.lineno, 'function':f.name}
                                               for f in traceback.extract_tb(exc.__traceback__)]}))
            if response_started:
                raise
            await JSONResponse({'success':False,'status':500,'message':'서버 오류가 발생했습니다.',
                                'request_id':request_id}, status_code=500)(scope, receive, emit)
        finally:
            route = getattr(scope.get('route'), 'path', 'unmatched')
            if route == 'unmatched':
                from starlette.routing import compile_path
                if self.templates is None:
                    self.templates = [(compile_path(path)[0], path) for path in sorted(self.schema()['paths'], key=lambda p: ('{' in p, p))]
                for pattern, template in self.templates:
                    if pattern.fullmatch(scope['path']):
                        route = template
                        break
            method = scope['method'] if scope['method'] in ('GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS') else 'OTHER'
            elapsed = round((time.perf_counter()-started)*1000, 2)
            with self.lock:
                self.counts[(method, route, status)] += 1
            self.buffer.add(method, route, status, elapsed)
            if status >= 400 or logger.isEnabledFor(logging.DEBUG):
                log = logger.error if status >= 500 else logger.warning if status >= 400 else logger.debug
                log(json.dumps({'event':'http_request','request_id':request_id,
                    'method':method,'route':route,'status':status,
                    'message':'request_completed',
                    'duration_ms':elapsed}, ensure_ascii=False))


def install_request_limits(app):
    from app.request_limits import RequestLimiter, RequestLimitMiddleware
    app.state.request_limiter = RequestLimiter()
    app.add_middleware(RequestLimitMiddleware, limiter=app.state.request_limiter)


def install_observability(app):
    # OAuth callback query strings contain short-lived provider authorization codes.
    logging.getLogger("uvicorn.access").disabled = True
    if not hasattr(app.state, 'request_limiter'):
        install_request_limits(app)
    counts, lock = Counter(), Lock()
    from app.services.api_metrics import MetricBuffer
    app.state.metric_buffer = MetricBuffer()
    app.add_middleware(APIMiddleware, counts=counts, lock=lock, buffer=app.state.metric_buffer, schema=lambda: app.openapi())
    @app.exception_handler(HTTPException)
    async def http_error(request, exc):
        return JSONResponse({'success':False, 'status':exc.status_code,
            'message':exc.detail if isinstance(exc.detail,str) else '요청 처리 실패',
            'detail':exc.detail, 'request_id':request.state.request_id},
            status_code=exc.status_code, headers=exc.headers)
    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Do not echo input: credentials and PII can be present in validation errors.
        return JSONResponse({'success':False,'status':422,'message':'입력값을 확인해 주세요.',
            'detail':[{'loc':e['loc'],'type':e['type']} for e in exc.errors()],
            'request_id':request.state.request_id}, status_code=422)
    @app.get('/admin/api-metrics', dependencies=[Depends(get_current_admin)])
    def metrics():
        with lock:
            rows = list(counts.items())
        total = sum(count for _,count in rows)
        success = sum(count for (_,_,status),count in rows if status < 400)
        endpoints = {}
        for (method, route, status), count in rows:
            item = endpoints.setdefault((method, route), {'method':method, 'route':route,
                'total':0, 'success':0, 'failure':0})
            item['total'] += count
            item['success' if status < 400 else 'failure'] += count
        for item in endpoints.values():
            item['success_rate'] = item['success'] / item['total']
            item['failure_rate'] = item['failure'] / item['total']
        return {'total':total,'success':success,'failure':total-success,
            'success_rate':success/total if total else 0,
            'failure_rate':(total-success)/total if total else 0,
            'scope':'current_process_since_start',
            'endpoints':[endpoints[key] for key in sorted(endpoints)],
            'requests':[{'method':m,'route':r,'status':s,'count':n} for (m,r,s),n in rows]}
