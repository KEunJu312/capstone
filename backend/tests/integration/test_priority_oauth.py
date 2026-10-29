from datetime import datetime, timedelta
from urllib.parse import urlsplit, parse_qs
import pytest
import requests
from app import models
from app.services.oauth import BROWSER_COOKIE, SIGNUP_COOKIE, digest


class ProviderResponse:
    def __init__(self, body): self.body=body
    def raise_for_status(self): pass
    def json(self): return self.body


def configure(monkeypatch, provider):
    monkeypatch.setenv(provider.upper()+'_CLIENT_ID','test-provider-client')
    monkeypatch.setenv(provider.upper()+'_CLIENT_SECRET','test-provider-secret')


def begin(client, monkeypatch, provider):
    configure(monkeypatch, provider)
    response=client.get(f'/auth/{provider}/login', follow_redirects=False)
    assert response.status_code==307
    state=parse_qs(urlsplit(response.headers['location']).query)['state'][0]
    assert state != 'TEST'
    assert 'httponly' in response.headers['set-cookie'].lower()
    return state


def mock_provider(monkeypatch, provider, identity='12345'):
    def post(url, **kwargs):
        assert kwargs['timeout']==(3,10)
        assert kwargs['data']['client_secret']=='test-provider-secret'
        assert '?' not in url
        return ProviderResponse({'access_token':'provider-only-token'})
    def get(url, **kwargs):
        assert kwargs['timeout']==(3,10)
        assert kwargs['headers']['Authorization']=='Bearer provider-only-token'
        return ProviderResponse({'id':identity,'properties':{'nickname':'소셜주민'}} if provider=='kakao'
            else {'resultcode':'00','response':{'id':identity,'nickname':'소셜주민'}})
    monkeypatch.setattr(requests,'post',post)
    monkeypatch.setattr(requests,'get',get)


@pytest.mark.parametrize('provider',['kakao','naver'])
def test_social_signup_requires_verified_browser_proof(client, db_session, region, monkeypatch, provider):
    payload={'ticket':'x'*32,'nickname':'소셜주민','region_id':region.id,
             'terms_accepted':True,'privacy_accepted':True,'policy_version':'2026-10-27'}
    assert client.post('/auth/social/signup',json=payload).status_code==401
    state=begin(client,monkeypatch,provider)
    mock_provider(monkeypatch,provider)
    callback=client.get(f'/auth/{provider}/callback',params={'code':'provider-code','state':state},follow_redirects=False)
    assert callback.status_code==307 and '/signup?' in callback.headers['location']
    assert 'access_token' not in callback.headers['location']
    payload['ticket']=parse_qs(urlsplit(callback.headers['location']).query)['ticket'][0]
    forged=client.post('/auth/social/signup',json={**payload,'ticket':'x'*32})
    assert forged.status_code==401
    created=client.post('/auth/social/signup',json=payload)
    assert created.status_code==200 and created.json()['access_token']
    saved=db_session.query(models.User).filter_by(login_provider=provider.upper(),social_id='12345').one()
    assert saved.is_admin is False and saved.password is None
    assert client.post('/auth/social/signup',json=payload).status_code==401


@pytest.mark.parametrize('provider',['kakao','naver'])
def test_existing_social_login_exchanges_browser_bound_code_once(client, db_session, user_factory, monkeypatch, provider):
    user=user_factory()
    user.login_provider=provider.upper();user.social_id='12345';user.password=None
    db_session.flush()
    state=begin(client,monkeypatch,provider)
    mock_provider(monkeypatch,provider)
    callback=client.get(f'/auth/{provider}/callback',params={'code':'provider-code','state':state},follow_redirects=False)
    url=urlsplit(callback.headers['location'])
    assert url.query=='' and 'token=' not in callback.headers['location']
    code=parse_qs(url.fragment)['code'][0]
    exchange=client.post('/auth/social/exchange',json={'code':code})
    assert exchange.status_code==200 and 'access_token' in exchange.json()
    assert exchange.headers['cache-control']=='no-store'
    assert client.post('/auth/social/exchange',json={'code':code}).status_code==401
    assert_oauth_failure(client.get(f'/auth/{provider}/callback',params={'code':'provider-code','state':state},follow_redirects=False))
    # A social-only account must not cause a bcrypt exception on local login.
    assert client.post('/auth/login',json={'email':user.email,'password':'incorrect-password'}).status_code==400


def test_state_is_required_expires_and_cannot_cross_providers(client, db_session, monkeypatch):
    state=begin(client,monkeypatch,'naver')
    browser = client.cookies.get(BROWSER_COOKIE)
    assert_oauth_failure(client.get('/auth/naver/callback',params={'code':'x','state':'TEST'},follow_redirects=False))
    client.cookies.set(BROWSER_COOKIE, browser, domain='testserver.local', path='/auth')
    assert_oauth_failure(client.get('/auth/kakao/callback',params={'code':'x','state':state},follow_redirects=False))
    client.cookies.set(BROWSER_COOKIE, browser, domain='testserver.local', path='/auth')
    grant=db_session.get(models.AuthGrant,digest(state))
    grant.expires_at=datetime.utcnow()-timedelta(seconds=1);db_session.flush()
    assert_oauth_failure(client.get('/auth/naver/callback',params={'code':'x','state':state},follow_redirects=False))


def test_state_from_another_browser_is_rejected(client, monkeypatch):
    state=begin(client,monkeypatch,'naver')
    client.cookies.clear()
    assert_oauth_failure(client.get('/auth/naver/callback',params={'code':'x','state':state},follow_redirects=False))


@pytest.mark.parametrize('identity',[None,'',False])
def test_invalid_provider_identity_never_issues_local_credentials(client, monkeypatch, identity):
    state=begin(client,monkeypatch,'naver')
    mock_provider(monkeypatch,'naver',identity)
    result=client.get('/auth/naver/callback',params={'code':'x','state':state},follow_redirects=False)
    assert_oauth_failure(result)
    assert 'access_token' not in result.text


def test_provider_timeout_has_safe_error_and_consumes_state(client, monkeypatch):
    state=begin(client,monkeypatch,'kakao')
    def fail(*a,**k): raise requests.Timeout('private-provider-details')
    monkeypatch.setattr(requests,'post',fail)
    result=client.get('/auth/kakao/callback',params={'code':'x','state':state},follow_redirects=False)
    assert_oauth_failure(result)
    assert 'private-provider-details' not in result.text
    assert_oauth_failure(client.get('/auth/kakao/callback',params={'code':'x','state':state},follow_redirects=False))


def test_production_requires_callback_config_and_sets_secure_cookies(client,monkeypatch):
    from app.routers import auth
    configure(monkeypatch,'naver')
    monkeypatch.setattr(auth,'FRONTEND_URL','https://community.example.test')
    monkeypatch.delenv('BACKEND_PUBLIC_URL',raising=False)
    monkeypatch.delenv('NAVER_REDIRECT_URI',raising=False)
    assert client.get('/auth/naver/login',follow_redirects=False).status_code==503
    monkeypatch.setenv('BACKEND_PUBLIC_URL','https://api.community.example.test')
    result=client.get('/auth/naver/login',follow_redirects=False)
    assert result.status_code==307
    assert 'secure' in result.headers['set-cookie'].lower()
    assert parse_qs(urlsplit(result.headers['location']).query)['redirect_uri']==[
        'https://api.community.example.test/auth/naver/callback']


def assert_oauth_failure(response):
    assert response.status_code == 307
    location = urlsplit(response.headers['location'])
    assert location.path == '/login'
    assert parse_qs(location.query) == {'error': ['oauth_failed']}
    assert not location.fragment
    assert response.headers['cache-control'] == 'no-store'
