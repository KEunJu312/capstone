import os
import secrets
import logging
from urllib.parse import urlencode, urlsplit
from datetime import datetime
from typing import Literal

import requests
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, Region
from app.schemas import UserCreate, UserLogin, UserResponse, TokenResponse
from app.security import hash_password, verify_password, create_access_token, get_current_user
from app.account_flows import ConsentInput, POLICY_VERSION, digest, issue_flow, read_flow
from app.services.oauth import BROWSER_COOKIE, SIGNUP_COOKIE, issue_grant, consume_grant, read_grant
from app.routers.account import ResetRequest, CodeInput, consume_code, issue_code
from app.routers.signup_identity import router as signup_identity_router, verified_signup_identity, TICKET

router = APIRouter(prefix="/auth", tags=["Auth"])
router.include_router(signup_identity_router)
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")


class SignupInput(UserCreate, ConsentInput):
    email_ticket: str = Field(pattern=r"^[a-f0-9]{32}\.[a-f0-9]{64}$")
    identity_ticket: str | None = Field(default=None, pattern=TICKET)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value):
        return ResetRequest(email=value).email

    @field_validator("nickname")
    @classmethod
    def valid_nickname(cls, value):
        value = value.strip()
        if not 2 <= len(value) <= 15 or any(c in value for c in "<>"):
            raise ValueError("닉네임은 2~15자로 입력해 주세요.")
        return value


def valid_region(db, region_id):
    region = db.get(Region, region_id)
    if not region or region.name not in tuple(f"경기도 용인시 {d}" for d in ("기흥구", "수지구", "처인구")):
        raise HTTPException(400, "용인시의 구를 선택해 주세요.")
    return region


def save_signup(db, user):
    from app.services.withdrawals import ensure_rejoin_allowed
    ensure_rejoin_allowed(db, email=user.email, provider=user.login_provider, social_id=user.social_id,
        identity_hash=user.identity_reference_hash)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "이미 사용 중인 계정 정보입니다. 로그인을 이용해 주세요.") from None
    db.refresh(user)
    return user


@router.post("/signup/email/request")
def signup_email(payload: ResetRequest, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    return issue_code(db, request, payload.email, "SIGNUP_EMAIL", None, background)


@router.post("/signup/email/confirm")
def confirm_signup_email(payload: CodeInput, request: Request, db: Session = Depends(get_db)):
    challenge = consume_code(db, payload, "SIGNUP_EMAIL", allow_unbound=True)
    _, ticket = issue_flow(db, request, "SIGNUP_READY", challenge.target_hash)
    return {"email_ticket": ticket, "message": "이메일을 확인했습니다. 10분 안에 가입을 완료해 주세요."}


@router.post("/signup", response_model=UserResponse, status_code=201)
def signup(user_in: SignupInput, db: Session = Depends(get_db)):
    flow = read_flow(db, user_in.email_ticket, "SIGNUP_READY")
    if not secrets.compare_digest(flow.target_hash, digest(digest(user_in.email))):
        raise HTTPException(400, "인증한 이메일과 일치하지 않습니다.")
    valid_region(db, user_in.region_id)
    if db.bind.dialect.name == 'postgresql':
        from sqlalchemy import text
        db.execute(text('SELECT pg_advisory_xact_lock(hashtextextended(:email, 0))'), {'email': user_in.email})
    if db.query(User.id).filter(func.lower(User.email) == user_in.email).first():
        raise HTTPException(409, "이미 가입한 이메일입니다. 로그인을 이용해 주세요.")
    from app.services.withdrawals import ensure_rejoin_allowed
    ensure_rejoin_allowed(db, email=user_in.email)
    identity = verified_signup_identity(db, user_in.identity_ticket, user_in.email_ticket)
    flow.consumed_at = datetime.utcnow()
    return save_signup(db, User(email=user_in.email, password=hash_password(user_in.password),
        region_id=user_in.region_id, nickname=user_in.nickname, email_verified_at=datetime.utcnow(),
        consented_at=datetime.utcnow(), consent_version=POLICY_VERSION, **identity))


def login_token(user):
    return {"access_token": create_access_token({"sub": str(user.id), "email": user.email or "", "region_id": user.region_id, "sv": user.session_version}), "token_type": "bearer"}


@router.post("/login", response_model=TokenResponse)
def login(user_in: UserLogin, request: Request, db: Session = Depends(get_db)):
    from app.security_windows import consume_budget
    consume_budget(db, "login-ip", request.client.host if request.client else "unknown", 100, 900)
    consume_budget(db, "login-account", user_in.email.strip().lower(), 20, 900)
    matches = db.query(User).filter(func.lower(User.email) == user_in.email, User.login_provider == "LOCAL").limit(2).all()
    if len(matches) > 1:
        raise HTTPException(409, '대소문자만 다른 중복 계정이 있습니다. 관리자에게 문의해 주세요.')
    user = matches[0] if matches else None
    if not user or not user.password or not verify_password(user_in.password, user.password):
        raise HTTPException(400, "이메일 또는 비밀번호가 올바르지 않습니다.")
    return login_token(user)


def oauth_setting(name):
    value = os.getenv(name, '').strip()
    # docker run --env-file preserves dotenv's surrounding quotes literally.
    if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
        value = value[1:-1].strip()
    return value or None


def config(provider):
    prefix = provider.upper()
    client_id = oauth_setting(prefix+'_CLIENT_ID')
    if not client_id:
        raise HTTPException(503, '소셜 로그인 설정이 준비되지 않았습니다.')
    redirect_uri = oauth_setting(prefix+'_REDIRECT_URI')
    if not redirect_uri:
        base = oauth_setting('BACKEND_PUBLIC_URL')
        if not base:
            frontend = urlsplit(FRONTEND_URL)
            if frontend.hostname not in ('localhost', '127.0.0.1'):
                raise HTTPException(503, '운영 소셜 로그인 콜백 주소를 설정해 주세요.')
            base = f'http://{frontend.hostname}:8000'
        redirect_uri = base.rstrip('/')+f'/auth/{provider}/callback'
    parsed = urlsplit(redirect_uri)
    if parsed.scheme not in ('http', 'https') or not parsed.hostname:
        raise HTTPException(503, '소셜 로그인 콜백 주소가 올바르지 않습니다.')
    if os.getenv('APP_ENV') == 'production':
        front = urlsplit(FRONTEND_URL)
        if front.scheme != 'https' or parsed.scheme != 'https':
            raise HTTPException(503, '운영 인증 주소에는 HTTPS가 필요합니다.')
    secret = oauth_setting(prefix+'_CLIENT_SECRET')
    if provider == 'naver' and not secret:
        raise HTTPException(503, '소셜 로그인 설정을 확인해 주세요.')
    return client_id, secret, redirect_uri


def cookie(response, name, value, seconds):
    response.set_cookie(name, value, max_age=seconds, httponly=True,
        secure=urlsplit(FRONTEND_URL).scheme == 'https', samesite='lax', path='/auth')


def start_oauth(provider, db, intent='login', email_consent=False):
    client_id, _, redirect_uri = config(provider)
    browser = secrets.token_urlsafe(32)
    state = issue_grant(db, 'state', browser, {'provider':provider, 'intent':intent})
    db.commit()
    host = 'https://kauth.kakao.com/oauth/authorize' if provider == 'kakao' else 'https://nid.naver.com/oauth2.0/authorize'
    params = {'client_id':client_id, 'redirect_uri':redirect_uri, 'response_type':'code', 'state':state}
    if email_consent:
        params.update({'scope':'account_email'} if provider == 'kakao' else {'auth_type':'reprompt'})
    response = RedirectResponse(host+'?'+urlencode(params))
    cookie(response, BROWSER_COOKIE, browser, 600)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Referrer-Policy'] = 'no-referrer'
    return response


@router.get('/kakao/login')
def kakao_login(intent: Literal['login', 'signup'] = 'login', email_consent: bool = False, db: Session = Depends(get_db)):
    return start_oauth('kakao', db, intent, email_consent)


@router.get('/naver/login')
def naver_login(intent: Literal['login', 'signup'] = 'login', email_consent: bool = False, db: Session = Depends(get_db)):
    return start_oauth('naver', db, intent, email_consent)


def provider_identity(provider, code, state):
    client_id, client_secret, redirect_uri = config(provider)
    kakao = provider == 'kakao'
    url = 'https://kauth.kakao.com/oauth/token' if kakao else 'https://nid.naver.com/oauth2.0/token'
    try:
        result = requests.post(url, data={'grant_type':'authorization_code',
            'client_id':client_id, 'client_secret':client_secret,
            'redirect_uri':redirect_uri, 'code':code, 'state':state}, timeout=(3, 10))
        if kakao and result.status_code == 401:
            failure = result.json()
            if isinstance(failure, dict) and failure.get('error_code') == 'KOE010':
                logging.getLogger(__name__).warning('oauth_client_configuration_error provider=kakao code=KOE010')
                raise HTTPException(503, '카카오 로그인 설정을 확인 중입니다. 잠시 후 다시 시도해 주세요.')
        result.raise_for_status()
        access_token = result.json().get('access_token')
        if not isinstance(access_token, str) or not access_token:
            raise ValueError('Missing provider token')
        url = 'https://kapi.kakao.com/v2/user/me' if kakao else 'https://openapi.naver.com/v1/nid/me'
        result = requests.get(url, headers={'Authorization':'Bearer '+access_token}, timeout=(3, 10))
        result.raise_for_status()
        body = result.json()
        if not kakao:
            if body.get('resultcode') != '00':
                raise ValueError('Provider rejected identity request')
            body = body['response']
        social_id = body.get('id')
        if isinstance(social_id, bool) or not isinstance(social_id, (str,int)) or not str(social_id).strip():
            raise ValueError('Missing provider identity')
        social_id = str(social_id)
        if len(social_id) > 255:
            raise ValueError('Invalid provider identity')
        account = (body.get('kakao_account') or {}) if kakao else body
        nickname = ((account.get('profile') or {}).get('nickname') or (body.get('properties') or {}).get('nickname')) if kakao else body.get('nickname')
        email = account.get('email')
        if kakao and (account.get('is_email_valid') is not True or account.get('is_email_verified') is not True
                      or account.get('email_needs_agreement') is True):
            email = None
        try:
            email = ResetRequest(email=email).email if isinstance(email, str) else None
        except ValueError:
            email = None
        return social_id, nickname if isinstance(nickname,str) else '동네이웃', email
    except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(502, '소셜 인증 제공자의 응답을 확인할 수 없습니다. 다시 로그인해 주세요.')


def finish_oauth(provider, request, code, state, db):
    browser = request.cookies.get(BROWSER_COOKIE)
    flow = consume_grant(db, state, 'state', browser, expected={'provider': provider})
    db.commit()
    social_id, nickname, email = provider_identity(provider, code, state)
    user = db.query(User).filter_by(login_provider=provider.upper(), social_id=social_id).first()
    if user:
        # Refresh only the provider contact; never replace local credentials or link by email.
        user.social_email = email
        intent = flow.get('intent', 'login')
        ticket = issue_grant(db, 'login', browser, {'user_id': user.id, 'session_version': user.session_version, 'intent':intent})
        destination = ('/signup#' + urlencode({'existing':ticket}) if intent == 'signup'
            else '/login#' + urlencode({'code': ticket}))
    else:
        ticket = issue_grant(db, 'signup', browser, {'provider': provider.upper(), 'social_id': social_id, 'nickname': nickname[:15], 'email':email})
        destination = '/signup?' + urlencode({'ticket': ticket})
    db.commit()
    response = RedirectResponse(FRONTEND_URL + destination)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Referrer-Policy'] = 'no-referrer'
    return response


@router.get('/{provider}/callback')
def oauth_callback(provider: Literal['kakao', 'naver'], request: Request, code: str = '', state: str = '', error: str = '', db: Session = Depends(get_db)):
    try:
        if error or not code:
            raise HTTPException(400, '소셜 로그인이 취소되었습니다.')
        return finish_oauth(provider, request, code, state, db)
    except HTTPException as exc:
        db.rollback()
        failure = 'oauth_configuration' if exc.status_code == 503 else 'oauth_failed'
        response = RedirectResponse(FRONTEND_URL + '/login?' + urlencode({'error':failure}))
        response.delete_cookie(BROWSER_COOKIE, path='/auth')
        response.headers['Cache-Control'] = 'no-store'
        response.headers['Referrer-Policy'] = 'no-referrer'
        return response


class OAuthTicketInput(BaseModel):
    ticket: str = Field(min_length=20, max_length=128)


@router.post('/social/existing')
def existing_social_account(payload: OAuthTicketInput, request: Request, response: Response, db: Session = Depends(get_db)):
    _, proof = read_grant(db, payload.ticket, 'login', request.cookies.get(BROWSER_COOKIE), expected={'intent':'signup'})
    user = db.get(User, proof['user_id'])
    if not user or user.session_version != proof.get('session_version', 0):
        raise HTTPException(401, '로그인을 다시 진행해 주세요.')
    region = db.get(Region, user.region_id) if user.region_id else None
    response.headers['Cache-Control'] = 'no-store'
    return {'provider':user.login_provider, 'nickname':user.nickname, 'region':region.name if region else None}


class LoginCode(BaseModel):
    code: str = Field(min_length=20, max_length=128)


def exchange_ticket(db, request, response, ticket):
    proof = consume_grant(db, ticket, 'login', request.cookies.get(BROWSER_COOKIE))
    user = db.get(User, proof['user_id'])
    if not user or user.session_version != proof.get('session_version', 0):
        raise HTTPException(401, '로그인을 다시 진행해 주세요.')
    result = login_token(user)
    db.commit()
    response.delete_cookie(BROWSER_COOKIE, path='/auth')
    response.headers['Cache-Control'] = 'no-store'
    return result


@router.post('/social/exchange', response_model=TokenResponse)
def exchange_login_code(payload: LoginCode, request: Request, response: Response, db: Session = Depends(get_db)):
    return exchange_ticket(db, request, response, payload.code)


@router.post('/social/session', response_model=TokenResponse)
def social_session(payload: OAuthTicketInput, request: Request, response: Response, db: Session = Depends(get_db)):
    return exchange_ticket(db, request, response, payload.ticket)


@router.post('/social/info')
def social_info(payload: OAuthTicketInput, request: Request, db: Session = Depends(get_db)):
    _, proof = read_grant(db, payload.ticket, 'signup', request.cookies.get(BROWSER_COOKIE))
    return {'provider': proof['provider'], 'nickname': proof['nickname']}


class SocialUserCreate(ConsentInput, OAuthTicketInput):
    identity_ticket: str | None = Field(default=None, pattern=TICKET)
    region_id: int = Field(gt=0)
    nickname: str = Field(min_length=2, max_length=15, pattern=r'^[^<>]+$')


@router.post('/social/signup', response_model=TokenResponse)
def social_signup(user_in: SocialUserCreate, request: Request, response: Response, db: Session = Depends(get_db)):
    if len(user_in.nickname.strip()) < 2:
        raise HTTPException(400, '닉네임은 2~15자로 입력해 주세요.')
    valid_region(db, user_in.region_id)
    grant, proof = read_grant(db, user_in.ticket, 'signup', request.cookies.get(BROWSER_COOKIE))
    if db.query(User.id).filter_by(login_provider=proof['provider'], social_id=proof['social_id']).first():
        raise HTTPException(409, '이미 가입한 소셜 계정입니다. 다시 로그인해 주세요.')
    from app.services.withdrawals import ensure_rejoin_allowed
    ensure_rejoin_allowed(db, provider=proof['provider'], social_id=proof['social_id'])
    identity = verified_signup_identity(db, user_in.identity_ticket, user_in.ticket)
    db.delete(grant)
    user = save_signup(db, User(login_provider=proof['provider'], social_id=proof['social_id'], social_email=proof.get('email'),
        region_id=user_in.region_id, nickname=user_in.nickname.strip(), consented_at=datetime.utcnow(), consent_version=POLICY_VERSION, **identity))
    response.delete_cookie(BROWSER_COOKIE, path='/auth')
    response.delete_cookie(SIGNUP_COOKIE, path='/auth')
    response.headers['Cache-Control'] = 'no-store'
    return login_token(user)


@router.post("/logout", status_code=204)
def logout(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Revoke all issued tokens for this account, including copied bearer tokens.
    db.query(User).filter(User.id == user.id).update(
        {User.session_version: User.session_version + 1}, synchronize_session=False)
    db.commit()
    return Response(status_code=204)
