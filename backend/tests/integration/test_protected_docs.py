import re
from datetime import datetime, timedelta, timezone
import jwt
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.database import get_db
from app.security import create_access_token, SECRET_KEY
from app.browser_session import BrowserSessionMiddleware, cookie_name
from app.http_security import SecurityBoundary
from app.observability import install_observability
from app.api_docs import install_api_docs
from app.protected_docs import install_protected_docs


@pytest.fixture
def docs_client(db_session, monkeypatch):
    monkeypatch.setenv('APP_ENV', 'production')
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    install_observability(app)
    app.add_middleware(BrowserSessionMiddleware)
    app.add_middleware(SecurityBoundary)
    @app.get('/health/ready')
    def ready(): return {'status':'ready'}
    app.dependency_overrides[get_db] = lambda: db_session
    install_api_docs(app)
    install_protected_docs(app)
    return TestClient(app, base_url='https://api.example.test')


def token(user):
    return create_access_token({'sub':str(user.id),'sv':user.session_version})


@pytest.mark.parametrize('path', ['/docs','/openapi.json'])
def test_docs_require_authentication_and_current_admin_role(docs_client, user_factory, db_session, path):
    assert docs_client.get(path).status_code == 401
    ordinary = user_factory()
    assert docs_client.get(path, headers={'Authorization':'Bearer '+token(ordinary)}).status_code == 403
    admin = user_factory(email='admin@example.test', is_admin=True)
    docs_client.cookies.set(cookie_name(), token(admin), domain='api.example.test', path='/')
    response = docs_client.get(path)
    assert response.status_code == 200
    assert 'no-store' in response.headers['cache-control']
    assert response.headers['x-robots-tag'] == 'noindex, nofollow, noarchive'
    admin.is_admin = False
    db_session.commit()
    assert docs_client.get(path).status_code == 403
    admin.is_admin = True
    admin.session_version += 1
    db_session.commit()
    assert docs_client.get(path).status_code == 401


def test_swagger_nonce_is_fresh_and_other_routes_keep_restrictive_csp(docs_client, user_factory):
    admin = user_factory(is_admin=True)
    docs_client.cookies.set(cookie_name(), token(admin), domain='api.example.test', path='/')
    response = docs_client.get('/docs', headers={'x-nonce':'attacker', 'Content-Security-Policy':"script-src *"})
    policy = response.headers['content-security-policy']
    nonce = re.search(r"'nonce-([^']+)'", policy).group(1)
    assert f'nonce="{nonce}"' in response.text
    assert 'attacker' not in policy and 'unsafe-eval' not in policy
    assert policy != docs_client.get('/docs').headers['content-security-policy']
    assert 'integrity="sha384-' in response.text
    assert '"supportedSubmitMethods": []' in response.text
    assert '"validatorUrl": null' in response.text
    assert '"persistAuthorization": false' in response.text
    assert token(admin) not in response.text
    assert docs_client.get('/health/ready').headers['content-security-policy'].startswith("default-src 'none'; frame-ancestors")
    assert docs_client.get('/redoc').status_code == 404


def test_schema_is_raw_even_with_envelope_and_docs_not_listed(docs_client, user_factory):
    admin = user_factory(is_admin=True)
    response = docs_client.get('/openapi.json', headers={'Authorization':'Bearer '+token(admin),'X-API-Envelope':'1'})
    assert response.status_code == 200
    data = response.json()
    assert data['openapi'].startswith('3.') and '/health/ready' in data['paths']
    assert '/docs' not in data['paths'] and '/openapi.json' not in data['paths']
    assert 'data' not in data


@pytest.mark.parametrize('bad', ['forged','expired'])
def test_invalid_admin_tokens_cannot_open_docs(docs_client, user_factory, bad):
    admin = user_factory(is_admin=True)
    value = jwt.encode({'sub':str(admin.id),'sv':0,'exp':datetime.now(timezone.utc)+timedelta(seconds=-10 if bad=='expired' else 300)},
        SECRET_KEY if bad=='expired' else 'wrong-test-signing-key-not-deployed',algorithm='HS256')
    assert docs_client.get('/docs', headers={'Authorization':'Bearer '+value}).status_code == 401
    assert docs_client.get('/openapi.json', headers={'Authorization':'Bearer '+value}).status_code == 401
