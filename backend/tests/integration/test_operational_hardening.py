from datetime import datetime
import json
import pytest
import requests
from fastapi import HTTPException
from pydantic import ValidationError
from app.schemas import VolunteerCreate
from app.security import create_access_token
from app import models

@pytest.mark.parametrize('password', ['안전한비밀번호🔐', '😀'*18, 'a'*72, ' spaces preserved '])
def test_unicode_password_roundtrip(client, region, password, db_session):
    payload=dict(email='edge@example.test', password=password, nickname='입력검증', region_id=region.id)
    # Existing passwords remain usable; new signup has a separate stronger policy.
    from app.security import hash_password
    db_session.add(models.User(email=payload['email'], password=hash_password(password), nickname=payload['nickname'], region_id=region.id, login_provider='LOCAL'))
    db_session.commit()
    assert client.post('/auth/login', json={k:payload[k] for k in ('email','password')}).status_code==200
    assert client.post('/auth/login', json={'email':payload['email'],'password':'wrong🔐password'}).status_code==400

@pytest.mark.parametrize('password', ['', None, 12345678, 'a'*73, '😀'*19, 'abc\x00defgh', 'abc\ndefgh', '\ud800abcdefgh'])
@pytest.mark.parametrize('endpoint', ['/auth/signup','/auth/login'])
def test_invalid_password_returns_sanitized_422(client, region, password, endpoint):
    payload=dict(email='edge@example.test',password=password)
    if endpoint.endswith('signup'): payload.update(nickname='입력검증',region_id=region.id)
    response=client.post(endpoint,content=json.dumps(payload),headers={'Content-Type':'application/json'})
    assert response.status_code==422
    assert response.json()['success'] is False
    assert 'input' not in str(response.json()['detail'])

@pytest.mark.parametrize('email', ['bad','x@@example.com','<x>@example.com','x y@example.com','',None])
def test_invalid_email(client,email):
    assert client.post('/auth/login',json={'email':email,'password':'password123'}).status_code==422

@pytest.mark.parametrize('birth',['2000-13-01','2025-02-29','2000-02-29'])
def test_unsupported_birth_field_not_silently_accepted(client,region,birth):
    response=client.post('/auth/signup',json=dict(email='birth@example.test',password='password123',nickname='입력검증',region_id=region.id,birth_date=birth))
    assert response.status_code==422
    assert any(e['type']=='extra_forbidden' for e in response.json()['detail'])

@pytest.mark.parametrize('date',['2026-13-01T12:00:00','2025-02-29T12:00:00','2026-04-31T12:00:00','2026-01-01T25:00:00','',1234567890,True,'1234567890','2026-01-01'])
def test_invalid_activity_dates(date):
    with pytest.raises(ValidationError):
        VolunteerCreate(title='활동',content='내용',location='용인',capacity=3,start_date=date,end_date='2028-03-01T12:00:00')

def test_leap_day_timezone_and_reversed_dates():
    data=dict(title='활동',content='내용',location='용인',capacity=3,start_date='2028-02-29T09:00:00+09:00',end_date='2028-03-01T00:00:00Z')
    assert VolunteerCreate(**data).start_date==datetime(2028,2,29)
    with pytest.raises(ValidationError): VolunteerCreate(**{**data,'end_date':data['start_date']})

def test_partial_activity_date_update_cannot_reverse_period(client,db_session,user_factory):
    user=user_factory()
    vol=models.Volunteer(title='활동',content='내용',location='용인',capacity=3,start_date=datetime(2028,1,1),end_date=datetime(2028,1,2),user_id=user.id,region_id=user.region_id,activity_type='COMMUNITY',reward_point=0)
    db_session.add(vol); db_session.flush()
    response=client.patch(f'/volunteers/{vol.id}',json={'start_date':'2028-01-03T00:00:00'},headers={'Authorization':'Bearer '+create_access_token({'sub':str(user.id)})})
    assert response.status_code==422
    db_session.refresh(vol)
    assert vol.start_date==datetime(2028,1,1)

def test_login_limit_and_no_forwarded_header_bypass(client):
    for _ in range(20):
        assert client.post('/auth/login',json={'email':'missing@example.test','password':'wrong'}).status_code==400
    response=client.post('/auth/login',json={},headers={'X-Forwarded-For':'203.0.113.99'})
    assert response.status_code==429
    assert int(response.headers['retry-after'])>0
    assert response.json()['request_id']==response.headers['x-request-id']
    assert response.headers['cache-control']=='no-store'
    assert client.get('/health/live').status_code==200

def test_readiness_db_failure_sanitized(client):
    from app.main import app
    from app.database import get_db
    previous=app.dependency_overrides[get_db]
    class Broken:
        def execute(self,*args): raise RuntimeError('secret database details')
    app.dependency_overrides[get_db]=lambda:Broken()
    try:
        response=client.get('/health/ready')
        assert response.status_code==503
        assert 'secret' not in response.text
    finally: app.dependency_overrides[get_db]=previous
    assert client.get('/health/ready').status_code==200

@pytest.mark.parametrize('payload',[{}, {'products':[]}, {'products':'invalid'}, {'products':[{'title':'bad','price':-1}]}])
def test_bad_catalog_keeps_existing_products(monkeypatch,db_session,payload):
    from app.routers.shop import sync_coupons_logic
    class Response:
        def raise_for_status(self): pass
        def json(self): return payload
    def get(*args,**kwargs):
        assert kwargs['timeout']==(3,10)
        return Response()
    monkeypatch.setattr(requests,'get',get)
    product=models.Product(name='유지',description='기존',price=100,category='COUPON',is_active=True)
    db_session.add(product);db_session.flush()
    with pytest.raises(HTTPException) as error: sync_coupons_logic(db_session)
    assert error.value.status_code==502
    db_session.refresh(product)
    assert product.is_active is True

def test_production_oauth_requires_https(monkeypatch):
    from app.routers import auth
    monkeypatch.setenv('APP_ENV','production');monkeypatch.setenv('NAVER_CLIENT_ID','test')
    monkeypatch.setenv('NAVER_REDIRECT_URI','http://example.test/auth/naver/callback')
    with pytest.raises(HTTPException) as error: auth.config('naver')
    assert error.value.status_code==503

def test_all_migrations_build_current_model_columns(db_session):
    import importlib.util
    import uuid
    from pathlib import Path
    from sqlalchemy import text, inspect
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from app.database import Base
    connection=db_session.connection()
    schema='migration_check_'+uuid.uuid4().hex
    connection.execute(text(f'CREATE SCHEMA {schema}'))
    connection.execute(text(f'SET LOCAL search_path TO {schema}'))
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    config = Config()
    config.set_main_option('script_location', str(Path(__file__).resolve().parents[2]/'alembic'))
    script = ScriptDirectory.from_config(config)
    with Operations.context(MigrationContext.configure(connection)):
        for revision in reversed(list(script.walk_revisions())):
            revision.module.upgrade()
    inspector=inspect(connection)
    for table in Base.metadata.sorted_tables:
        assert inspector.has_table(table.name), table.name
        actual={c['name'] for c in inspector.get_columns(table.name)}
        assert set(table.columns.keys())<=actual, (table.name, set(table.columns.keys())-actual)
    connection.execute(text('SET LOCAL search_path TO public'))
    connection.execute(text(f'DROP SCHEMA {schema} CASCADE'))


def test_upload_limit_is_separate_from_login(client):
    for _ in range(10):
        client.post('/missions/verify', files={'file':('test.png',b'not-image','image/png')})
    response=client.post('/missions/verify',files={'file':('test.png',b'not-image','image/png')})
    assert response.status_code==429
    assert client.post('/auth/login',json={'email':'missing@example.test','password':'wrong'}).status_code==400


def test_swagger_documents_rate_limit(client):
    assert '429' in client.get('/openapi.json').json()['paths']['/auth/login']['post']['responses']


def test_signed_token_without_expiry_is_rejected(client,user_factory):
    import jwt
    from app import security
    user=user_factory()
    token=jwt.encode({'sub':str(user.id)},security.SECRET_KEY,algorithm=security.ALGORITHM)
    assert client.get('/admin/api-metrics',headers={'Authorization':'Bearer '+token}).status_code==401
