import os
import secrets
from urllib.parse import urlencode, urlsplit

import requests
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field, field_validator
from typing import Literal
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, Region
from app.schemas import UserCreate, UserLogin, UserResponse, TokenResponse
from app.security import hash_password, verify_password, create_access_token
from app.services.oauth import BROWSER_COOKIE, SIGNUP_COOKIE, issue_grant, consume_grant

router = APIRouter(prefix='/auth', tags=['Auth'])
FRONTEND_URL = os.getenv('FRONTEND_URL', 'http://localhost:3000').rstrip('/')
TIMEOUT = (3, 10)


def token_for(user):
    return {'access_token':create_access_token({'sub':str(user.id), 'email':user.email or '',
            'region_id':user.region_id}), 'token_type':'bearer'}


def commit_account(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, '이미 등록된 계정이거나 가입 정보가 충돌합니다.')


@router.post('/signup', response_model=UserResponse, status_code=201)
def signup(user_in: UserCreate, db: Session = Depends(get_db)):
    if db.query(User).filter(func.lower(User.email) == user_in.email).first():
        raise HTTPException(400, '이미 가입된 이메일입니다.')
    if not db.get(Region, user_in.region_id):
        raise HTTPException(400, '존재하지 않는 지역 ID입니다.')
    # Serializes the same normalized email without locking all signups.
    if db.bind.dialect.name == 'postgresql':
        from sqlalchemy import text
        db.execute(text('SELECT pg_advisory_xact_lock(hashtextextended(:email, 0))'), {'email':user_in.email})
        if db.query(User).filter(func.lower(User.email) == user_in.email).first():
            raise HTTPException(409, '이미 가입된 이메일입니다.')
    user = User(email=user_in.email, password=hash_password(user_in.password),
                region_id=user_in.region_id, nickname=user_in.nickname)
    db.add(user)
    commit_account(db)
    db.refresh(user)
    return user


@router.post('/login', response_model=TokenResponse)
def login(user_in: UserLogin, db: Session = Depends(get_db)):
    matches = db.query(User).filter(func.lower(User.email) == user_in.email).limit(2).all()
    if len(matches) > 1:
        raise HTTPException(409, '대소문자만 다른 중복 계정이 있습니다. 관리자에게 문의해 주세요.')
    user = matches[0] if matches else None
    if not user or not verify_password(user_in.password, user.password):
        raise HTTPException(400, '이메일 또는 비밀번호가 올바르지 않습니다.')
    return token_for(user)


def config(provider):
    prefix = provider.upper()
    client_id = os.getenv(prefix+'_CLIENT_ID')
    if not client_id:
        raise HTTPException(503, '소셜 로그인 설정이 준비되지 않았습니다.')
    redirect_uri = os.getenv(prefix+'_REDIRECT_URI')
    if not redirect_uri:
        base = os.getenv('BACKEND_PUBLIC_URL')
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
    return client_id, os.getenv(prefix+'_CLIENT_SECRET'), redirect_uri


def cookie(response, name, value, seconds):
    response.set_cookie(name, value, max_age=seconds, httponly=True,
        secure=urlsplit(FRONTEND_URL).scheme == 'https', samesite='lax', path='/auth')


def start_oauth(provider, db):
    client_id, _, redirect_uri = config(provider)
    browser = secrets.token_urlsafe(32)
    state = issue_grant(db, 'state', browser, {'provider':provider})
    db.commit()
    host = 'https://kauth.kakao.com/oauth/authorize' if provider == 'kakao' else 'https://nid.naver.com/oauth2.0/authorize'
    response = RedirectResponse(host+'?'+urlencode({'client_id':client_id,
        'redirect_uri':redirect_uri, 'response_type':'code', 'state':state}))
    cookie(response, BROWSER_COOKIE, browser, 600)
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Referrer-Policy'] = 'no-referrer'
    return response


@router.get('/kakao/login')
def kakao_login(db: Session = Depends(get_db)):
    return start_oauth('kakao', db)


@router.get('/naver/login')
def naver_login(db: Session = Depends(get_db)):
    return start_oauth('naver', db)


def provider_identity(provider, code, state):
    client_id, client_secret, redirect_uri = config(provider)
    kakao = provider == 'kakao'
    url = 'https://kauth.kakao.com/oauth/token' if kakao else 'https://nid.naver.com/oauth2.0/token'
    try:
        result = requests.post(url, data={'grant_type':'authorization_code',
            'client_id':client_id, 'client_secret':client_secret,
            'redirect_uri':redirect_uri, 'code':code, 'state':state}, timeout=TIMEOUT)
        result.raise_for_status()
        access_token = result.json().get('access_token')
        if not isinstance(access_token, str) or not access_token:
            raise ValueError('Missing provider token')
        url = 'https://kapi.kakao.com/v2/user/me' if kakao else 'https://openapi.naver.com/v1/nid/me'
        result = requests.get(url, headers={'Authorization':'Bearer '+access_token}, timeout=TIMEOUT)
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
        nickname = (body.get('properties') or {}).get('nickname') if kakao else body.get('nickname')
        return social_id, nickname if isinstance(nickname,str) else '동네이웃'
    except (requests.RequestException, ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(502, '소셜 인증 제공자의 응답을 확인할 수 없습니다. 다시 로그인해 주세요.')


def finish_oauth(provider, request, code, state, db):
    browser = request.cookies.get(BROWSER_COOKIE)
    consume_grant(db, state, 'state', browser, expected={'provider':provider})
    # A callback state cannot be replayed even if the provider fails afterwards.
    db.commit()
    social_id, nickname = provider_identity(provider, code, state)
    user = db.query(User).filter_by(login_provider=provider.upper(), social_id=social_id).first()
    if user:
        login_code = issue_grant(db, 'login', browser, {'user_id':user.id})
        response = RedirectResponse(FRONTEND_URL+'/login#'+urlencode({'code':login_code}))
    else:
        ticket = issue_grant(db, 'signup', browser, {'provider':provider.upper(), 'social_id':social_id})
        response = RedirectResponse(FRONTEND_URL+'/signup?'+urlencode({
            'provider':provider.upper(), 'social_id':social_id, 'nickname':nickname}))
        cookie(response, SIGNUP_COOKIE, ticket, 300)
    db.commit()
    response.headers['Cache-Control'] = 'no-store'
    response.headers['Referrer-Policy'] = 'no-referrer'
    return response


@router.get('/kakao/callback')
def kakao_callback(request: Request, code: str, state: str, db: Session = Depends(get_db)):
    return finish_oauth('kakao', request, code, state, db)


@router.get('/naver/callback')
def naver_callback(request: Request, code: str, state: str, db: Session = Depends(get_db)):
    return finish_oauth('naver', request, code, state, db)


class SocialUserCreate(BaseModel):
    login_provider: Literal["KAKAO", "NAVER"]
    social_id: str = Field(min_length=1, max_length=255)
    region_id: int = Field(gt=0)
    nickname: str = Field(min_length=2, max_length=15)

    @field_validator('nickname', mode='before')
    @classmethod
    def trim_nickname(cls, value):
        return value.strip() if isinstance(value,str) else value


@router.post('/social/signup', response_model=TokenResponse)
def social_signup(user_in: SocialUserCreate, request: Request, response: Response, db: Session = Depends(get_db)):
    proof = consume_grant(db, request.cookies.get(SIGNUP_COOKIE), 'signup', request.cookies.get(BROWSER_COOKIE),
        expected={'provider':user_in.login_provider,'social_id':user_in.social_id})
    if not db.get(Region, user_in.region_id):
        raise HTTPException(400, '존재하지 않는 지역 ID입니다.')
    if db.query(User).filter_by(login_provider=proof['provider'], social_id=proof['social_id']).first():
        raise HTTPException(409, '이미 가입된 소셜 계정입니다.')
    user = User(login_provider=proof['provider'],social_id=proof['social_id'],
        region_id=user_in.region_id,nickname=user_in.nickname.strip())
    db.add(user)
    commit_account(db)
    response.delete_cookie(SIGNUP_COOKIE, path='/auth')
    response.delete_cookie(BROWSER_COOKIE, path='/auth')
    response.headers['Cache-Control'] = 'no-store'
    return token_for(user)


class LoginCode(BaseModel):
    code: str = Field(min_length=20, max_length=128)


@router.post('/social/exchange', response_model=TokenResponse)
def exchange_login_code(payload: LoginCode, request: Request, response: Response, db: Session = Depends(get_db)):
    proof = consume_grant(db, payload.code, 'login', request.cookies.get(BROWSER_COOKIE))
    user = db.get(User, proof['user_id'])
    if not user:
        raise HTTPException(401, '로그인을 다시 진행해 주세요.')
    result = token_for(user)
    db.commit()
    response.delete_cookie(BROWSER_COOKIE, path='/auth')
    response.headers['Cache-Control'] = 'no-store'
    return result
