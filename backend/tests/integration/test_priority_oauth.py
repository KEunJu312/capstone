from datetime import datetime, timedelta
from urllib.parse import urlsplit, parse_qs
import pytest
import requests
from app import models
from app.services.oauth import BROWSER_COOKIE, SIGNUP_COOKIE, digest


class ProviderResponse:
    def __init__(self, body, status_code=200): self.body=body;self.status_code=status_code
    def raise_for_status(self): pass
    def json(self): return self.body


def assert_oauth_failure(response):
    assert response.status_code == 307
    url = urlsplit(response.headers['location'])
    assert url.path == '/login' and parse_qs(url.query) == {'error': ['oauth_failed']}
    assert not url.fragment and 'access_token' not in response.text
    assert response.headers['cache-control'] == 'no-store'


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


def mock_provider(monkeypatch, provider, identity='12345', email='Social@Example.Test', **email_flags):
    def post(url, **kwargs):
        assert kwargs['timeout']==(3,10)
        assert kwargs['data']['client_secret']=='test-provider-secret'
        assert '?' not in url
        return ProviderResponse({'access_token':'provider-only-token'})
    def get(url, **kwargs):
        assert kwargs['timeout']==(3,10)
        assert kwargs['headers']['Authorization']=='Bearer provider-only-token'
        return ProviderResponse({'id':identity,'properties':{'nickname':'소셜주민'},
            'kakao_account': {'email':email,'is_email_valid':True,'is_email_verified':True, **email_flags}} if provider=='kakao'
            else {'resultcode':'00','response':{'id':identity,'nickname':'소셜주민','email':email}})
    monkeypatch.setattr(requests,'post',post)
    monkeypatch.setattr(requests,'get',get)


@pytest.mark.parametrize('provider',['kakao','naver'])
def test_social_signup_requires_verified_browser_proof(client, db_session, region, monkeypatch, provider, signup_identity_ticket):
    payload={'login_provider':provider.upper(),'social_id':'12345','nickname':'소셜주민','region_id':region.id}
    assert client.post('/auth/social/signup',json=payload).status_code==422
    assert client.post('/auth/social/signup',json={'ticket':'x'*32,'nickname':'소셜주민','region_id':region.id,
        'terms_accepted':True,'privacy_accepted':True,'policy_version':'2026-10-27'}).status_code==401

    state=begin(client,monkeypatch,provider)
    mock_provider(monkeypatch,provider)
    callback=client.get(f'/auth/{provider}/callback',params={'code':'provider-code','state':state},follow_redirects=False)
    assert callback.status_code==307 and '/signup?' in callback.headers['location']
    assert 'access_token' not in callback.headers['location']
    forged=client.post('/auth/social/signup',json={**payload,'social_id':'forged-identity'})
    assert forged.status_code==422
    ticket=parse_qs(urlsplit(callback.headers['location']).query)['ticket'][0]
    payload={'ticket':ticket,'nickname':'소셜주민','region_id':region.id,'terms_accepted':True,'privacy_accepted':True,'policy_version':'2026-10-27'}
    payload['identity_ticket'] = signup_identity_ticket(ticket)

    created=client.post('/auth/social/signup',json=payload)
    assert created.status_code==200 and created.json()['access_token']
    saved=db_session.query(models.User).filter_by(login_provider=provider.upper(),social_id='12345').one()
    assert saved.is_admin is False and saved.password is None
    assert saved.social_email == ('social@example.test' if provider == 'naver' else None)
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
    db_session.refresh(user)
    assert user.social_email == ('social@example.test' if provider == 'naver' else None)
    me = client.get('/users/me', headers={'Authorization':'Bearer '+exchange.json()['access_token']}).json()
    assert me['email'] == ('social@example.test' if provider == 'naver' else user.email)
    assert me['email_from_social'] is (provider == 'naver')
    assert exchange.headers['cache-control']=='no-store'
    assert client.post('/auth/social/exchange',json={'code':code}).status_code==401
    assert_oauth_failure(client.get(f'/auth/{provider}/callback',params={'code':'provider-code','state':state},follow_redirects=False))
    # A social-only account must not cause a bcrypt exception on local login.
    assert client.post('/auth/login',json={'email':user.email,'password':'incorrect-password'}).status_code==400


def test_state_is_required_expires_and_cannot_cross_providers(client, db_session, monkeypatch):
    state=begin(client,monkeypatch,'naver')
    browser=client.cookies.get(BROWSER_COOKIE)
    assert_oauth_failure(client.get('/auth/naver/callback',params={'code':'x','state':'TEST'},follow_redirects=False))
    client.cookies.set(BROWSER_COOKIE,browser,domain='testserver.local',path='/auth')
    assert_oauth_failure(client.get('/auth/kakao/callback',params={'code':'x','state':state},follow_redirects=False))

    grant=db_session.get(models.AuthGrant,digest(state))
    grant.expires_at=datetime.utcnow()-timedelta(seconds=1);db_session.flush()
    client.cookies.set(BROWSER_COOKIE,browser,domain='testserver.local',path='/auth')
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


@pytest.mark.parametrize('provider', ['naver', 'kakao'])
@pytest.mark.parametrize('quote', ['"', "'", ''])
def test_docker_env_quotes_are_removed_from_authorize_and_token_requests(client, monkeypatch, provider, quote):
    configure(monkeypatch, provider)
    monkeypatch.setenv(provider.upper()+'_CLIENT_ID', f' {quote}test-provider-client{quote} ')
    monkeypatch.setenv(provider.upper()+'_CLIENT_SECRET', f' {quote}test-provider-secret{quote} ')
    monkeypatch.setenv(provider.upper()+'_REDIRECT_URI', f'{quote}http://testserver/auth/{provider}/callback{quote}')
    response = client.get(f'/auth/{provider}/login', follow_redirects=False)
    assert response.status_code == 307
    query = parse_qs(urlsplit(response.headers['location']).query)
    assert query['client_id'] == ['test-provider-client']
    assert query['redirect_uri'] == [f'http://testserver/auth/{provider}/callback']
    mock_provider(monkeypatch, provider)
    from app.routers.auth import provider_identity
    assert provider_identity(provider, 'test-code', query['state'][0])[0] == '12345'


@pytest.mark.parametrize('provider', ['naver', 'kakao'])
def test_quoted_empty_client_id_is_rejected(client, monkeypatch, provider):
    configure(monkeypatch, provider)
    monkeypatch.setenv(provider.upper()+'_CLIENT_ID', ' " " ')
    assert client.get(f'/auth/{provider}/login', follow_redirects=False).status_code == 503


@pytest.mark.parametrize('provider', ['naver', 'kakao'])
def test_withdrawn_social_account_rejects_old_credentials_and_rejoin_callback(
    client, db_session, user_factory, region, monkeypatch, tmp_path, provider
):
    from app.routers.auth import login_token
    from app.services import withdrawals
    monkeypatch.setattr(withdrawals, 'REPORT', tmp_path/'withdrawals.xlsx')
    user = user_factory()
    user.login_provider = provider.upper(); user.social_id = '12345'; user.password = None
    db_session.flush()
    user_id = user.id
    token = login_token(user)['access_token']
    state = begin(client, monkeypatch, provider)
    mock_provider(monkeypatch, provider)
    callback = client.get(f'/auth/{provider}/callback', params={'code':'x','state':state}, follow_redirects=False)
    code = parse_qs(urlsplit(callback.headers['location']).fragment)['code'][0]
    headers = {'Authorization':'Bearer '+token}
    result = client.request('DELETE', '/users/me', headers=headers,
        json={'reason':'NOT_USING','acknowledged':True,'confirmation':'탈퇴'})
    assert result.status_code == 200
    assert db_session.get(models.User, user_id) is None
    ledger = db_session.query(models.Withdrawal).filter_by(user_id=user_id).one()
    assert ledger.social_hash and ledger.login_provider == provider.upper()
    assert client.get('/users/me', headers=headers).status_code == 401
    assert client.post('/auth/social/exchange', json={'code':code}).status_code == 401
    state = begin(client, monkeypatch, provider)
    callback = client.get(f'/auth/{provider}/callback', params={'code':'x','state':state}, follow_redirects=False)
    destination = urlsplit(callback.headers['location'])
    assert destination.path == '/signup' and not destination.fragment
    ticket = parse_qs(destination.query)['ticket'][0]
    result = client.post('/auth/social/signup', json={'ticket':ticket,'region_id':region.id,
        'nickname':'재가입이웃','terms_accepted':True,'privacy_accepted':True,'policy_version':'2026-10-27'})
    assert result.status_code == 403 and '30' in result.text
    assert db_session.query(models.User).filter_by(login_provider=provider.upper(), social_id='12345').count() == 0


@pytest.mark.parametrize('provider', ['naver', 'kakao'])
def test_signup_intent_existing_account_requires_browser_bound_summary_and_exchange(
    client, db_session, user_factory, monkeypatch, provider
):
    user = user_factory()
    user.login_provider = provider.upper(); user.social_id = '12345'; user.password = None
    db_session.flush()
    configure(monkeypatch, provider); mock_provider(monkeypatch, provider)
    start = client.get(f'/auth/{provider}/login?intent=signup', follow_redirects=False)
    state = parse_qs(urlsplit(start.headers['location']).query)['state'][0]
    callback = client.get(f'/auth/{provider}/callback', params={'code':'x','state':state}, follow_redirects=False)
    destination = urlsplit(callback.headers['location'])
    assert destination.path == '/signup' and destination.query == ''
    ticket = parse_qs(destination.fragment)['existing'][0]
    cookies = dict(client.cookies)
    client.cookies.clear()
    assert client.post('/auth/social/existing', json={'ticket':ticket}).status_code == 401
    client.cookies.update(cookies)
    result = client.post('/auth/social/existing', json={'ticket':ticket})
    assert result.status_code == 200 and result.headers['cache-control'] == 'no-store'
    assert result.json() == {'provider':provider.upper(),'nickname':user.nickname,'region':'경기도 용인시 기흥구'}
    assert 'access_token' not in result.text and user.email not in result.text
    assert client.post('/auth/social/exchange', json={'code':ticket}).status_code == 200
    assert client.post('/auth/social/existing', json={'ticket':ticket}).status_code == 401
    assert db_session.query(models.User).filter_by(login_provider=provider.upper(),social_id='12345').count() == 1


def test_login_intent_code_cannot_read_signup_account_summary(client, db_session, user_factory, monkeypatch):
    user = user_factory();user.login_provider='NAVER';user.social_id='12345'
    db_session.flush()
    state=begin(client,monkeypatch,'naver');mock_provider(monkeypatch,'naver')
    callback=client.get('/auth/naver/callback',params={'code':'x','state':state},follow_redirects=False)
    code=parse_qs(urlsplit(callback.headers['location']).fragment)['code'][0]
    assert client.post('/auth/social/existing',json={'ticket':code}).status_code==401


def test_kakao_secret_failure_has_safe_diagnostic_without_provider_body(client, monkeypatch, caplog):
    state=begin(client,monkeypatch,'kakao')
    monkeypatch.setattr(requests,'post',lambda *a,**k:ProviderResponse(
        {'error':'invalid_client','error_code':'KOE010','error_description':'private-client-secret-and-code'},401))
    response=client.get('/auth/kakao/callback',params={'code':'private-auth-code','state':state},follow_redirects=False)
    assert parse_qs(urlsplit(response.headers['location']).query)=={'error':['oauth_configuration']}
    assert 'KOE010' in caplog.text
    assert 'private-client-secret-and-code' not in caplog.text and 'private-auth-code' not in caplog.text


@pytest.mark.parametrize('provider', ['naver', 'kakao'])
def test_social_deletion_always_records_thirty_day_cooldown(client, db_session, user_factory, region, monkeypatch, provider):
    from app.services.accounts import delete_account
    from app.routers.auth import login_token
    user=user_factory();user.login_provider=provider.upper();user.social_id='12345';user.password=None
    db_session.flush()
    user_id=user.id;token=login_token(user)['access_token']
    count=db_session.query(models.Withdrawal).count()
    delete_account(db_session,user_id)
    assert db_session.get(models.User,user_id) is None
    assert db_session.query(models.Withdrawal).count()==count+1
    assert client.get('/users/me',headers={'Authorization':'Bearer '+token}).status_code==401
    state=begin(client,monkeypatch,provider);mock_provider(monkeypatch,provider)
    response=client.get(f'/auth/{provider}/callback',params={'code':'x','state':state},follow_redirects=False)
    ticket=parse_qs(urlsplit(response.headers['location']).query)['ticket'][0]
    result=client.post('/auth/social/signup',json={'ticket':ticket,'region_id':region.id,'nickname':'새소셜주민',
        'terms_accepted':True,'privacy_accepted':True,'policy_version':'2026-10-27'})
    assert result.status_code==403 and '30' in result.text


@pytest.mark.parametrize('provider', ['kakao', 'naver'])
def test_provider_email_collision_never_links_accounts_and_refreshes_contact(client, db_session, user_factory, monkeypatch, provider):
    local = user_factory(email='shared@example.test')
    social = user_factory(email='manual@example.test')
    social.login_provider = provider.upper(); social.social_id = '12345'; social.password = None
    db_session.commit()
    for email in ['shared@example.test', 'updated@example.test', None]:
        state = begin(client, monkeypatch, provider)
        mock_provider(monkeypatch, provider, email=email)
        callback = client.get(f'/auth/{provider}/callback', params={'code':'x','state':state}, follow_redirects=False)
        code = parse_qs(urlsplit(callback.headers['location']).fragment)['code'][0]
        token = client.post('/auth/social/exchange', json={'code':code}).json()['access_token']
        me = client.get('/users/me', headers={'Authorization':'Bearer '+token}).json()
        assert me['id'] == social.id and me['email'] == ((email if provider == 'naver' else None) or 'manual@example.test')
        assert me['email_from_social'] is (provider == 'naver' and bool(email))
        db_session.refresh(social); db_session.refresh(local)
        assert social.email == 'manual@example.test' and local.email == 'shared@example.test'
        assert social.social_email == (email if provider == 'naver' else None) and local.social_email is None


@pytest.mark.parametrize('provider', ['kakao', 'naver'])
@pytest.mark.parametrize('email', [None, '', 'not-an-email', ['x@example.test'], 'x'*255+'@example.test'])
def test_unavailable_provider_email_does_not_invent_an_address_or_block_login(monkeypatch, provider, email):
    configure(monkeypatch, provider); mock_provider(monkeypatch, provider, email=email)
    from app.routers.auth import provider_identity
    assert provider_identity(provider, 'code', 'state')[2] is None


def test_kakao_does_not_collect_email_even_when_included_in_provider_response(monkeypatch):
    configure(monkeypatch, 'kakao'); mock_provider(monkeypatch, 'kakao')
    from app.routers.auth import provider_identity
    assert provider_identity('kakao', 'code', 'state')[2] is None


@pytest.mark.parametrize('provider,param,value', [('naver','auth_type','reprompt')])
def test_email_reconsent_is_opt_in_and_keeps_browser_bound_state(client, monkeypatch, provider, param, value):
    configure(monkeypatch, provider)
    default = client.get(f'/auth/{provider}/login', follow_redirects=False)
    assert param not in parse_qs(urlsplit(default.headers['location']).query)
    response = client.get(f'/auth/{provider}/login?email_consent=true', follow_redirects=False)
    query = parse_qs(urlsplit(response.headers['location']).query)
    assert query[param] == [value] and query['state']
    assert 'httponly' in response.headers['set-cookie'].lower()
    mock_provider(monkeypatch, provider)
    client.cookies.clear()
    assert_oauth_failure(client.get(f'/auth/{provider}/callback', params={'code':'x','state':query['state'][0]}, follow_redirects=False))



def test_kakao_login_never_requests_email_scope(client, monkeypatch):
    configure(monkeypatch, "kakao")
    response = client.get("/auth/kakao/login?email_consent=true", follow_redirects=False)
    assert "scope" not in parse_qs(urlsplit(response.headers["location"]).query)
