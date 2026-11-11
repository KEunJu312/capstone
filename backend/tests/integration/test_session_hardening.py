import os
import time
from datetime import datetime, timedelta
import pytest
from fastapi import HTTPException
from app.security import create_access_token
from app.browser_session import cookie_name
from app.security_windows import consume_budget
from app.models import SecurityWindow


def test_browser_login_hides_token_requires_origin_and_revokes_session(client, user_factory, monkeypatch):
    monkeypatch.setenv('FRONTEND_URL', 'http://browser.test')
    user = user_factory()
    headers = {'Origin': 'http://browser.test', 'X-Browser-Session': '1'}
    payload = {'email': user.email, 'password': 'Test-password-123!'}
    assert client.post('/auth/login', json=payload, headers={'X-Browser-Session':'1'}).status_code == 403
    response = client.post('/auth/login', json=payload, headers=headers)
    assert response.status_code == 200
    marker = response.json()['access_token']
    assert marker.startswith('cookie-session.')
    assert response.json()['token_type'] == 'cookie'
    assert 'HttpOnly' in response.headers['set-cookie']
    assert 'SameSite=lax' in response.headers['set-cookie']
    assert 'Domain=' not in response.headers['set-cookie']
    token = client.cookies.get(cookie_name())
    assert token and token not in response.text
    assert client.get('/users/me', headers=headers).json()['id'] == user.id
    assert client.post('/auth/logout').status_code == 403
    assert client.post('/auth/logout', headers={**headers, 'Origin':'http://evil.test'}).status_code == 403
    assert client.post('/auth/logout', headers=headers).status_code == 204
    assert client.cookies.get(cookie_name()) is None
    assert client.get('/users/me', headers={'Authorization':'Bearer '+token}).status_code == 401


def test_production_cookie_secure_and_cookie_only_token_response(client, user_factory, monkeypatch):
    monkeypatch.setenv('APP_ENV', 'production')
    monkeypatch.setenv('FRONTEND_URL', 'https://browser.test')
    user = user_factory(is_admin=True)
    headers = {'Origin':'https://browser.test', 'X-Browser-Session':'1'}
    response = client.post('/auth/login', json={'email': user.email, 'password':'Test-password-123!'}, headers=headers)
    cookie = response.headers['set-cookie']
    assert '__Host-moyeoyong-session=' in cookie and '; Secure' in cookie and '; Path=/' in cookie
    # Cookie clients cannot obtain a readable token by omitting the browser header.
    token = response.cookies.get('__Host-moyeoyong-session')
    response = client.put('/account/admin-region', json={'district':'기흥구'},
        headers={'Origin':'https://browser.test','Cookie':'__Host-moyeoyong-session='+token})
    assert response.status_code == 200
    assert response.json()['token_type'] == 'cookie'
    assert response.json()['access_token'].startswith('cookie-session.')


def test_login_account_budget_survives_ip_change_and_memory_reset(client, user_factory, db_session):
    from app.account_flows import digest
    user = user_factory()
    db_session.add(SecurityWindow(key=digest('login-account:'+user.email.lower()), count=20,
        expires_at=datetime.utcnow()+timedelta(minutes=15)))
    db_session.commit()
    client.app.state.request_limiter.clear()
    response = client.post('/auth/login', json={'email':user.email,'password':'Test-password-123!'},
        headers={'X-Forwarded-For':'192.0.2.99'})
    assert response.status_code == 429 and int(response.headers['retry-after']) > 0


def test_budget_is_shared_by_instances_and_expires(db_session):
    consume_budget(db_session, 'test', 'user', 1, 60)
    with pytest.raises(HTTPException) as error:
        consume_budget(db_session, 'test', 'user', 1, 60)
    assert error.value.status_code == 429
    row = db_session.query(SecurityWindow).one()
    row.expires_at = datetime.utcnow()-timedelta(seconds=1)
    db_session.commit()
    consume_budget(db_session, 'test', 'user', 1, 60)


@pytest.mark.parametrize('admin', [False, True])
def test_login_renews_day_old_counter_with_production_autoflush_disabled(client, user_factory, db_session, admin):
    from app.account_flows import digest
    user = user_factory(is_admin=admin)
    key = digest('login-ip:testclient')
    db_session.add(SecurityWindow(key=key, count=100, expires_at=datetime.utcnow()-timedelta(days=2)))
    db_session.add(SecurityWindow(key=digest('unused-expired'), count=3, expires_at=datetime.utcnow()-timedelta(days=3)))
    db_session.add(SecurityWindow(key=digest('active-other'), count=7, expires_at=datetime.utcnow()+timedelta(minutes=10)))
    db_session.commit()
    db_session.autoflush = False
    response = client.post('/auth/login', json={'email':user.email,'password':'Test-password-123!'})
    assert response.status_code == 200
    db_session.expire_all()
    renewed = db_session.get(SecurityWindow, key)
    assert renewed.count == 1 and renewed.expires_at > datetime.utcnow()
    assert db_session.get(SecurityWindow, digest('unused-expired')) is None
    assert db_session.get(SecurityWindow, digest('active-other')).count == 7
    me = client.get('/users/me', headers={'Authorization':'Bearer '+response.json()['access_token']})
    assert me.status_code == 200 and me.json()['is_admin'] is admin


def test_residence_replay_rejected_before_provider_and_cross_region_reads_preserved(client, user_factory, monkeypatch):
    from app.routers import regions
    user = user_factory()
    calls = []
    monkeypatch.setattr(regions, 'locate_region', lambda *args: calls.append(args) or {'district':'기흥구'})
    headers = {'Authorization':'Bearer '+create_access_token({'sub':str(user.id),'sv':0})}
    data = {'latitude':37.27,'longitude':127.1,'accuracy':10,'collected_at':time.time()*1000,
        'location_accepted':True,'policy_version':'2026-10-27'}
    assert client.post('/account/residence-verification', json=data, headers=headers).status_code == 200
    assert client.post('/account/residence-verification', json=data, headers=headers).status_code == 429
    assert len(calls) == 1
    # A region filter is still a reader's choice, not an authentication restriction.
    assert client.get('/posts?region_id=3', headers=headers).status_code == 200


def test_application_role_can_write_but_cannot_ddl_or_change_migrations(db_session):
    from pathlib import Path
    from uuid import uuid4
    from sqlalchemy import text
    from sqlalchemy.exc import DBAPIError
    schema = db_session.execute(text('SELECT current_schema()')).scalar_one()
    assert schema.startswith('feedback_test_')
    role = 'audit_app_' + uuid4().hex
    db_session.execute(text('CREATE TABLE role_probe (id serial PRIMARY KEY, content text)'))
    db_session.execute(text('CREATE TABLE IF NOT EXISTS alembic_version (version_num varchar(32) PRIMARY KEY)'))
    script = (Path(__file__).resolve().parents[3] / 'scripts/provision_app_role.sql').read_text()
    lines = [line for line in script.splitlines() if not line.startswith(('\\', '--')) and line not in ('BEGIN;', 'COMMIT;')]
    script = '\n'.join(lines).replace('ourtown_app', role).replace('public', schema).replace(":'app_password'", "'synthetic-only-not-deployed'")
    for statement in script.split(';'):
        if statement.strip(): db_session.execute(text(statement))
    db_session.execute(text('SET LOCAL ROLE ' + role))
    try:
        assert db_session.execute(text("INSERT INTO role_probe(content) VALUES ('test') RETURNING id")).scalar_one() > 0
        assert db_session.execute(text('SELECT count(*) FROM role_probe')).scalar_one() == 1
        for statement in ('CREATE TABLE denied (id int)', 'TRUNCATE role_probe', "UPDATE alembic_version SET version_num='bad'"):
            with pytest.raises(DBAPIError):
                with db_session.begin_nested(): db_session.execute(text(statement))
    finally:
        db_session.execute(text('RESET ROLE'))
    # Role/grants and test data are transactionally rolled back by the fixture.


def test_production_refuses_superuser_database(db_session, monkeypatch):
    from app.runtime_permissions import validate_runtime_role
    with pytest.raises(RuntimeError, match='unprivileged'):
        validate_runtime_role(db_session)


def test_budget_serializes_concurrent_workers():
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from uuid import uuid4
    from sqlalchemy.orm import Session
    from app.database import engine
    from app.account_flows import digest
    identity = uuid4().hex
    barrier = Barrier(2)
    def attempt():
        with Session(engine) as db:
            barrier.wait(timeout=10)
            try:
                consume_budget(db, 'parallel-test', identity, 1, 60)
                return 200
            except HTTPException as error:
                return error.status_code
    try:
        with ThreadPoolExecutor(max_workers=2) as workers:
            assert sorted(workers.map(lambda _: attempt(), range(2))) == [200, 429]
    finally:
        with Session(engine) as db:
            db.query(SecurityWindow).filter_by(key=digest('parallel-test:'+identity)).delete()
            db.commit()


def test_budget_cleanup_skips_another_requests_locked_expired_counter():
    from concurrent.futures import ThreadPoolExecutor
    from uuid import uuid4
    from sqlalchemy.orm import Session
    from app.database import engine
    from app.account_flows import digest
    identity = uuid4().hex
    keys = [digest('cleanup-test:'+identity+suffix) for suffix in ('-locked', '-other')]
    with Session(engine) as db:
        db.add(SecurityWindow(key=keys[0], count=10, expires_at=datetime.utcnow()-timedelta(days=2)))
        db.commit()
    def other_request():
        with Session(engine, autoflush=False) as db:
            consume_budget(db, 'cleanup-test', identity+'-other', 10, 60)
    try:
        with ThreadPoolExecutor(max_workers=1) as workers:
            with Session(engine, autoflush=False) as db:
                locked = db.get(SecurityWindow, keys[0], with_for_update=True)
                try:
                    workers.submit(other_request).result(timeout=5)
                    assert locked.count == 10
                    consume_budget(db, 'cleanup-test', identity+'-locked', 10, 60)
                    db.expire_all()
                    assert db.get(SecurityWindow, keys[0]).count == 1
                finally:
                    db.rollback()
    finally:
        with Session(engine) as db:
            db.query(SecurityWindow).filter(SecurityWindow.key.in_(keys)).delete(synchronize_session=False)
            db.commit()
