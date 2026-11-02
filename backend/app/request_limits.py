"""Bounded per-process limits. Trust only the ASGI client resolved by the server.

For multiple workers use an ingress/shared limiter. Forwarded headers must only
be trusted from configured proxy IPs, never from arbitrary Internet clients.
"""
import math
import time
from threading import Lock
from starlette.responses import JSONResponse


class RequestLimiter:
    def __init__(self, capacity=10000, clock=time.monotonic):
        self.buckets = {}
        self.lock = Lock()
        self.capacity, self.clock = capacity, clock

    def check(self, key, limit, window=60):
        now = self.clock()
        with self.lock:
            # Bound both retained memory and the number of identities we accept.
            for old in [k for k, (_, expires) in self.buckets.items() if expires <= now]:
                del self.buckets[old]
            count, expires = self.buckets.get(key, (0, now + window))
            if count >= limit or (key not in self.buckets and len(self.buckets) >= self.capacity):
                return max(1, math.ceil(expires - now))
            self.buckets[key] = (count + 1, expires)
        return 0

    def clear(self):
        with self.lock:
            self.buckets.clear()


class RequestLimitMiddleware:
    def __init__(self, app, limiter):
        self.app, self.limiter = app, limiter

    async def __call__(self, scope, receive, send):
        if scope['type'] == 'http':
            headers = dict(scope.get('headers', []))
            path = scope['path']
            group = None
            if path.rstrip('/') in ('/auth/login', '/auth/signup', '/auth/social/signup', '/auth/social/exchange') and scope['method'] == 'POST':
                group, limit = 'auth', 20
            elif path.rstrip('/') in ('/auth/naver/login', '/auth/kakao/login'):
                group, limit = 'auth', 20
            elif path.rstrip('/') == '/account/password' and scope['method'] == 'POST':
                group, limit = 'password-change', 5
            elif path.rstrip('/') in ('/regions/location', '/account/residence-verification'):
                group, limit = 'location', 30
            elif scope['method'] in ('POST', 'PUT', 'PATCH') and headers.get(b'content-type', b'').lower().startswith(b'multipart/form-data'):
                group, limit = 'upload', 10
            if group:
                client = scope.get('client')
                retry = self.limiter.check((client[0] if client else 'unknown', group), limit)
                if retry:
                    response = JSONResponse({'success': False, 'status': 429,
                        'message': '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
                        'request_id': scope.get('state', {}).get('request_id')},
                        status_code=429, headers={'Retry-After': str(retry)})
                    return await response(scope, receive, send)
        return await self.app(scope, receive, send)
