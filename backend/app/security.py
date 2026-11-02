import os
from datetime import datetime, timedelta
import bcrypt
import jwt
from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from dotenv import load_dotenv

from app.database import get_db
from app import models

# .env 파일 로드
load_dotenv()

# 토큰 암호화 키 및 설정 (하드코딩 제거, 환경변수에서 로드)
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY or not SECRET_KEY.strip():
    raise RuntimeError("SECRET_KEY must be configured before starting the API")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 유효기간 1일

def hash_password(password: str) -> str:
    if len(password.encode("utf-8")) > 72:
        raise HTTPException(400, "비밀번호는 UTF-8 기준 72바이트 이내로 입력해 주세요.")
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    if not isinstance(plain_password, str) or not isinstance(hashed_password, str):
        return False
    try:
        if len(plain_password.encode("utf-8")) > 72:
            return False
        return bcrypt.checkpw(plain_password.encode("utf-8"), hashed_password.encode("utf-8"))
    except (ValueError, TypeError):
        return False

def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

# Swagger에서 토큰만 직접 입력받기 위한 Bearer 인증 객체
security = HTTPBearer(auto_error=False)

def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: Session = Depends(get_db)
) -> models.User:
    from app.browser_session import cookie_name
    browser = request.headers.get("x-browser-session") == "1"
    token = request.cookies.get(cookie_name()) if browser or credentials is None else credentials.credentials
    if not token:
        raise HTTPException(401, "로그인이 필요합니다.")
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="로그인 인증에 실패했습니다.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM], options={"require": ["exp", "sub"]})
        user_id: str = payload.get("sub")
        if not isinstance(user_id, str) or not user_id.isdecimal():
            raise credentials_exception
    except jwt.PyJWTError:
        raise credentials_exception

    user = db.query(models.User).filter(models.User.id == int(user_id)).first()
    if user is None or payload.get("sv", 0) != user.session_version:
        raise credentials_exception
    return user


optional_security = HTTPBearer(auto_error=False)


def get_optional_user(request: Request, credentials: HTTPAuthorizationCredentials = Depends(optional_security), db: Session = Depends(get_db)):
    try:
        return get_current_user(request, credentials, db)
    except HTTPException:
        return None


def visible_authors(query, model, user, db):
    if user is None:
        return query
    from sqlalchemy import or_, select
    excluded = select(models.UserPreference.target_id).where(
        models.UserPreference.owner_id == user.id,
        or_(models.UserPreference.blocked.is_(True), models.UserPreference.hidden.is_(True)))
    return query.filter(model.user_id.not_in(excluded))


def ensure_not_blocked(db, actor_id, owner_id):
    if actor_id == owner_id:
        return
    from sqlalchemy import and_, or_
    rule = db.query(models.UserPreference).filter(models.UserPreference.blocked.is_(True), or_(
        and_(models.UserPreference.owner_id == actor_id, models.UserPreference.target_id == owner_id),
        and_(models.UserPreference.owner_id == owner_id, models.UserPreference.target_id == actor_id))).first()
    if rule:
        raise HTTPException(403, "사용자 차단 설정으로 이 게시물과 상호작용할 수 없습니다.")


def require_email_verified(user):
    if not user.is_admin and user.login_provider == "LOCAL" and not user.email_verified_at:
        raise HTTPException(403, "계정 정보에서 가입 이메일을 인증해 주세요.")


RESIDENCE_VALID_DAYS = 90


def residence_valid(user):
    return bool(user.residence_verified_at and user.residence_region_id == user.region_id and
        user.residence_verified_at <= datetime.utcnow() < user.residence_verified_at + timedelta(days=RESIDENCE_VALID_DAYS))


def require_community_access(user):
    if user.is_admin:
        return
    require_email_verified(user)
    if not user.phone_verified_at or not user.identity_reference_hash:
        raise HTTPException(403, "본인확인을 진행해주세요.")
    if not residence_valid(user):
        raise HTTPException(403, "거주 지역 인증을 진행해주세요.")
