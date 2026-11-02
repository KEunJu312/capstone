import asyncio
import json
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from app.http_security import SecurityBoundary
from app.security import create_access_token


def test_cross_origin_writes_rejected_but_same_origin_and_bearer_clients_allowed(monkeypatch):
    monkeypatch.setenv('APP_ENV','production')
    monkeypatch.setenv('FRONTEND_URL','https://moyeoyong.me')
    app=FastAPI(); app.add_middleware(SecurityBoundary)
    calls=[]
    @app.post('/write')
    def write(): calls.append(1); return {'ok':True}
    client=TestClient(app)
    assert client.post('/write',headers={'Origin':'https://evil.test'}).status_code==403
    assert client.post('/write',headers={'Origin':'null'}).status_code==403
    assert calls==[]
    for headers in ({'Origin':'https://moyeoyong.me'}, {}):
        response=client.post('/write',headers=headers)
        assert response.status_code==200
        assert response.headers['x-frame-options']=='DENY'
        assert response.headers['strict-transport-security']=='max-age=15552000'


def test_body_limits_cover_chunked_and_false_length_before_endpoint(monkeypatch):
    import app.http_security as security
    monkeypatch.setattr(security,'JSON_LIMIT',8)
    called=[]
    async def endpoint(scope, receive, send): called.append(1)
    async def check(headers, chunks):
        messages=iter([{'type':'http.request','body':chunk,'more_body':i<len(chunks)-1} for i,chunk in enumerate(chunks)])
        sent=[]
        async def receive(): return next(messages)
        async def send(message): sent.append(message)
        await SecurityBoundary(endpoint)({'type':'http','method':'POST','headers':headers},receive,send)
        return sent[0]['status']
    assert asyncio.run(check([], [b'12345',b'6789']))==413
    assert asyncio.run(check([(b'content-length',b'1')], [b'123456789']))==413
    assert asyncio.run(check([(b'content-length',b'5')], [b'123']))==400
    assert asyncio.run(check([(b'content-length',b'9')], []))==413
    assert asyncio.run(check([(b'content-length',b'1'),(b'content-length',b'1')],[]))==400
    assert called==[]


def test_valid_body_replayed_and_timeout_rejected(monkeypatch):
    import app.http_security as security
    app=FastAPI();app.add_middleware(SecurityBoundary)
    @app.post('/echo')
    async def echo(request:Request): return await request.json()
    assert TestClient(app).post('/echo',json={'hello':'world'}).json()=={'hello':'world'}
    monkeypatch.setattr(security,'BODY_TIMEOUT',0.001)
    sent=[]
    async def receive(): await asyncio.sleep(1)
    async def send(message): sent.append(message)
    async def unreachable(*args): raise AssertionError('endpoint must not run')
    asyncio.run(SecurityBoundary(unreachable)({'type':'http','method':'POST','headers':[]},receive,send))
    assert sent[0]['status']==408


def test_logout_revokes_copied_tokens_and_does_not_revoke_other_users(client,user_factory):
    owner=user_factory();other=user_factory(email='other@example.test')
    def auth(user): return {'Authorization':'Bearer '+create_access_token({'sub':str(user.id),'sv':user.session_version})}
    token=auth(owner);other_token=auth(other)
    assert client.get('/users/me',headers=token).status_code==200
    assert client.post('/auth/logout',headers=token).status_code==204
    assert client.get('/users/me',headers=token).status_code==401
    assert client.get('/users/me',headers=other_token).status_code==200
    assert client.post('/auth/logout',headers=token).status_code==401


def test_expired_and_forged_tokens_and_admin_access_rejected(client,user_factory):
    import jwt
    from datetime import datetime, timedelta, timezone
    from app.security import SECRET_KEY
    user=user_factory()
    claims={'sub':str(user.id),'sv':user.session_version,'exp':datetime.now(timezone.utc)+timedelta(minutes=5)}
    forged=jwt.encode(claims,'different-test-signing-key-at-least-32-bytes',algorithm='HS256')
    expired=jwt.encode({**claims,'exp':datetime.now(timezone.utc)-timedelta(seconds=5)},SECRET_KEY,algorithm='HS256')
    for token in (forged,expired):
        assert client.get('/users/me',headers={'Authorization':'Bearer '+token}).status_code==401
    valid=jwt.encode(claims,SECRET_KEY,algorithm='HS256')
    assert client.get('/admin/api-metrics',headers={'Authorization':'Bearer '+valid}).status_code==403
