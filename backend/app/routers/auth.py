import os
import secrets
import urllib.parse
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
from app.security import hash_password, verify_password, create_access_token
from app.account_flows import ConsentInput, TicketInput, POLICY_VERSION, digest, issue_flow, read_flow
from app.routers.account import ResetRequest, CodeInput, consume_code, issue_code

router = APIRouter(prefix="/auth", tags=["Auth"])
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")


class SignupInput(UserCreate, ConsentInput):
    email_ticket: str = Field(pattern=r"^[a-f0-9]{32}\.[a-f0-9]{64}$")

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
    if db.query(User.id).filter(func.lower(User.email) == user_in.email).first():
        raise HTTPException(409, "이미 가입한 이메일입니다. 로그인을 이용해 주세요.")
    flow.consumed_at = datetime.utcnow()
    return save_signup(db, User(email=user_in.email, password=hash_password(user_in.password),
        region_id=user_in.region_id, nickname=user_in.nickname, email_verified_at=datetime.utcnow(),
        consented_at=datetime.utcnow(), consent_version=POLICY_VERSION))


def login_token(user):
    return {"access_token": create_access_token({"sub": str(user.id), "email": user.email or "", "region_id": user.region_id, "sv": user.session_version}), "token_type": "bearer"}


@router.post("/login", response_model=TokenResponse)
def login(user_in: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == user_in.email.strip().lower(), User.login_provider == "LOCAL").first()
    if not user or not user.password or not verify_password(user_in.password, user.password):
        raise HTTPException(400, "이메일 또는 비밀번호가 올바르지 않습니다.")
    return login_token(user)


def provider_config(provider):
    name = provider.upper()
    client_id, client_secret = os.getenv(f"{name}_CLIENT_ID"), os.getenv(f"{name}_CLIENT_SECRET")
    redirect_uri = os.getenv(f"{name}_REDIRECT_URI", f"http://localhost:8000/auth/{provider}/callback")
    if not client_id or (provider == "naver" and not client_secret):
        raise HTTPException(503, "소셜 로그인 설정을 확인해 주세요.")
    return client_id, client_secret, redirect_uri


@router.get("/{provider}/login")
def oauth_login(provider: Literal["kakao", "naver"], request: Request, db: Session = Depends(get_db)):
    client_id, _, redirect_uri = provider_config(provider)
    _, ticket = issue_flow(db, request, "OAUTH_STATE", secrets.token_hex(16), context={"provider": provider})
    endpoint = "https://kauth.kakao.com/oauth/authorize" if provider == "kakao" else "https://nid.naver.com/oauth2.0/authorize"
    response = RedirectResponse(endpoint + "?" + urllib.parse.urlencode({"client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code", "state": ticket}))
    response.set_cookie(f"moyeo_oauth_{provider}", ticket, max_age=600, httponly=True, secure=FRONTEND_URL.startswith("https:"), samesite="lax", path=f"/auth/{provider}/callback")
    return response


def provider_identity(provider, code, state):
    client_id, secret, redirect_uri = provider_config(provider)
    token_url = "https://kauth.kakao.com/oauth/token" if provider == "kakao" else "https://nid.naver.com/oauth2.0/token"
    try:
        token_response = requests.post(token_url, data={"grant_type": "authorization_code", "client_id": client_id,
            "client_secret": secret, "redirect_uri": redirect_uri, "code": code, "state": state}, timeout=(3, 5))
        token_response.raise_for_status()
        access = token_response.json().get("access_token")
        if not isinstance(access, str) or not access:
            raise ValueError()
        url = "https://kapi.kakao.com/v2/user/me" if provider == "kakao" else "https://openapi.naver.com/v1/nid/me"
        profile_response = requests.get(url, headers={"Authorization": "Bearer " + access}, timeout=(3, 5))
        profile_response.raise_for_status()
        profile = profile_response.json()
        data = profile if provider == "kakao" else profile.get("response", {})
        social_id = data.get("id")
        if not social_id or not isinstance(social_id, (str, int)):
            raise ValueError()
        nickname = data.get("properties", {}).get("nickname", "카카오이웃") if provider == "kakao" else data.get("nickname", "네이버이웃")
        return str(social_id), str(nickname)[:15]
    except (requests.RequestException, ValueError, TypeError, AttributeError):
        raise HTTPException(502, "소셜 계정을 확인하지 못했습니다. 다시 로그인해 주세요.") from None


@router.get("/{provider}/callback")
def oauth_callback(provider: Literal["kakao", "naver"], request: Request, state: str = "", code: str = "", error: str = "", db: Session = Depends(get_db)):
    browser_ticket = ""
    try:
        cookie = request.cookies.get(f"moyeo_oauth_{provider}", "")
        if not state or not secrets.compare_digest(state, cookie):
            raise HTTPException(400, "로그인 요청이 일치하지 않습니다.")
        flow = read_flow(db, state, "OAUTH_STATE")
        if (flow.context or {}).get("provider") != provider or error or not code:
            raise HTTPException(400, "소셜 로그인이 취소되었습니다.")
        flow.consumed_at = datetime.utcnow(); db.commit()
        social_id, nickname = provider_identity(provider, code, state)
        user = db.query(User).filter(User.login_provider == provider.upper(), User.social_id == social_id).first()
        if user:
            _, ticket = issue_flow(db, request, "LOGIN_HANDOFF", provider + social_id, user.id, {"session_version": user.session_version})
            destination = "/login?ticket=" + ticket
        else:
            _, ticket = issue_flow(db, request, "SOCIAL_SIGNUP", provider + social_id, context={"provider": provider.upper(), "social_id": social_id, "nickname": nickname})
            destination = "/signup?ticket=" + ticket
        response = RedirectResponse(FRONTEND_URL + destination)
        browser_ticket = ticket
    except HTTPException:
        db.rollback()
        response = RedirectResponse(FRONTEND_URL + "/login?error=oauth_failed")
    response.delete_cookie(f"moyeo_oauth_{provider}", path=f"/auth/{provider}/callback")
    if browser_ticket:
        response.set_cookie("moyeo_social_ticket", digest(browser_ticket), max_age=600, httponly=True,
            secure=FRONTEND_URL.startswith("https:"), samesite="lax", path="/auth/social")
    return response


def browser_flow(db, request, ticket, purpose):
    if not secrets.compare_digest(request.cookies.get("moyeo_social_ticket", ""), digest(ticket)):
        raise HTTPException(400, "소셜 로그인을 시작한 브라우저에서 다시 진행해 주세요.")
    return read_flow(db, ticket, purpose)


@router.post("/social/session", response_model=TokenResponse)
def social_session(payload: TicketInput, request: Request, response: Response, db: Session = Depends(get_db)):
    flow = browser_flow(db, request, payload.ticket, "LOGIN_HANDOFF")
    user = db.get(User, flow.user_id)
    if not user or user.session_version != (flow.context or {}).get("session_version"):
        raise HTTPException(400, "로그인 요청이 만료되었습니다.")
    flow.consumed_at = datetime.utcnow(); db.commit()
    response.delete_cookie("moyeo_social_ticket", path="/auth/social")
    return login_token(user)


@router.post("/social/info")
def social_info(payload: TicketInput, request: Request, db: Session = Depends(get_db)):
    flow = browser_flow(db, request, payload.ticket, "SOCIAL_SIGNUP")
    return {"provider": flow.context["provider"], "nickname": flow.context["nickname"]}


class SocialUserCreate(ConsentInput, TicketInput):
    region_id: int
    nickname: str = Field(min_length=2, max_length=15, pattern=r"^[^<>]+$")


@router.post("/social/signup", response_model=TokenResponse)
def social_signup(user_in: SocialUserCreate, request: Request, response: Response, db: Session = Depends(get_db)):
    if len(user_in.nickname.strip()) < 2:
        raise HTTPException(400, "닉네임은 2~15자로 입력해 주세요.")
    flow = browser_flow(db, request, user_in.ticket, "SOCIAL_SIGNUP")
    valid_region(db, user_in.region_id)
    context = flow.context
    if db.query(User.id).filter(User.login_provider == context["provider"], User.social_id == context["social_id"]).first():
        raise HTTPException(409, "이미 가입한 소셜 계정입니다. 다시 로그인해 주세요.")
    flow.consumed_at = datetime.utcnow()
    user = save_signup(db, User(login_provider=context["provider"], social_id=context["social_id"],
        region_id=user_in.region_id, nickname=user_in.nickname.strip(), consented_at=datetime.utcnow(), consent_version=POLICY_VERSION))
    response.delete_cookie("moyeo_social_ticket", path="/auth/social")
    return login_token(user)
