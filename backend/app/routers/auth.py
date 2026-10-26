import os
import requests
import urllib.parse
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, Region
from app.schemas import UserCreate, UserLogin, UserResponse, TokenResponse
from app.security import hash_password, verify_password, create_access_token

router = APIRouter(prefix="/auth", tags=["Auth"])

@router.post("/signup", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def signup(user_in: UserCreate, db: Session = Depends(get_db)):
    # 1. 이미 가입된 이메일인지 검증
    existing_user = db.query(User).filter(User.email == user_in.email).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="이미 가입된 이메일입니다.")

    # 2. 유효한 지역 ID인지 검증
    region = db.query(Region).filter(Region.id == user_in.region_id).first()
    if not region:
        raise HTTPException(status_code=400, detail="존재하지 않는 지역 ID입니다.")

    # 3. 비밀번호 해싱 후 DB 저장
    hashed = hash_password(user_in.password)
    new_user = User(
        email=user_in.email,
        password=hashed,
        region_id=user_in.region_id,
        nickname=user_in.nickname
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    return new_user

@router.post("/login", response_model=TokenResponse)
def login(user_in: UserLogin, db: Session = Depends(get_db)):
    # 1. 사용자 조회
    user = db.query(User).filter(User.email == user_in.email).first()
    if not user:
        raise HTTPException(status_code=400, detail="이메일 또는 비밀번호가 올바르지 않습니다.")

    # 2. 비밀번호 일치 여부 확인
    if not verify_password(user_in.password, user.password):
        raise HTTPException(status_code=400, detail="이메일 또는 비밀번호가 올바르지 않습니다.")

    # 3. JWT 발급 (user_id, email, region_id 포함)
    token = create_access_token({
        "sub": str(user.id),
        "email": user.email or "",
        "region_id": user.region_id
    })

    return {"access_token": token, "token_type": "bearer"}


# ==========================================
# 🌟 소셜 로그인 (카카오/네이버) API 영역
# ==========================================

FRONTEND_URL = os.getenv("FRONTEND_URL", "http://32.237.53.49:3000")

# --- 1. 카카오 로그인 API ---
# .env 파일에서 KAKAO_CLIENT_ID 값을 자동으로 불러옵니다.
KAKAO_CLIENT_ID = os.getenv("KAKAO_CLIENT_ID")
KAKAO_CLIENT_SECRET = os.getenv("KAKAO_CLIENT_SECRET")
KAKAO_REDIRECT_URI = os.getenv("KAKAO_REDIRECT_URI", "http://32.237.53.49:8000/auth/kakao/callback")

@router.get("/kakao/login")
def kakao_login():
    if not KAKAO_CLIENT_ID:
        raise HTTPException(status_code=500, detail="서버 환경 변수(카카오 키)가 설정되지 않았습니다.")
    
    # 카카오 로그인 창으로 리다이렉트
    auth_url = f"https://kauth.kakao.com/oauth/authorize?client_id={KAKAO_CLIENT_ID}&redirect_uri={KAKAO_REDIRECT_URI}&response_type=code"
    return RedirectResponse(url=auth_url)

# --- 1. 카카오 로그인 API ---
@router.get("/kakao/callback")
def kakao_callback(code: str, db: Session = Depends(get_db)):
    token_res = requests.post("https://kauth.kakao.com/oauth/token", data={
        "grant_type": "authorization_code",
        "client_id": KAKAO_CLIENT_ID,
        "client_secret": KAKAO_CLIENT_SECRET,
        "redirect_uri": KAKAO_REDIRECT_URI,
        "code": code
    })
    access_token = token_res.json().get("access_token")

# 🌟 닉네임 가져오기 추가
    user_info = requests.get("https://kapi.kakao.com/v2/user/me", headers={"Authorization": f"Bearer {access_token}"}).json()
    social_id = str(user_info.get("id"))
    nickname = user_info.get("properties", {}).get("nickname", "카카오이웃") # 카카오 닉네임 추출

    user = db.query(User).filter(User.login_provider == "KAKAO", User.social_id == social_id).first()

    if user:
        token = create_access_token({"sub": str(user.id), "email": user.email or "", "region_id": user.region_id})
        return RedirectResponse(url=f"{FRONTEND_URL}/login?token={token}")
    else:
        # 한글 닉네임이 깨지지 않도록 인코딩하여 전달
        encoded_nickname = urllib.parse.quote(nickname)
        return RedirectResponse(url=f"{FRONTEND_URL}/signup?provider=KAKAO&social_id={social_id}&nickname={encoded_nickname}")

    # 2. 토큰으로 유저 고유번호(social_id) 조회
    user_res = requests.get("https://kapi.kakao.com/v2/user/me", headers={"Authorization": f"Bearer {access_token}"})
    social_id = str(user_res.json().get("id"))

    # 3. 우리 DB에 있는지 확인
    user = db.query(User).filter(User.login_provider == "KAKAO", User.social_id == social_id).first()

    if user:
        # 기존 회원이면 토큰 만들어서 로그인 처리
        token = create_access_token({"sub": str(user.id), "region_id": user.region_id})
        return RedirectResponse(url=f"{FRONTEND_URL}/login?token={token}")
    else:
        # 신규 회원이면 회원가입 페이지로 패스
        return RedirectResponse(url=f"{FRONTEND_URL}/signup?provider=KAKAO&social_id={social_id}")


# --- 2. 네이버 로그인 API ---
# .env 파일에서 네이버 키 값들을 자동으로 불러옵니다.
NAVER_CLIENT_ID = os.getenv("NAVER_CLIENT_ID")
NAVER_CLIENT_SECRET = os.getenv("NAVER_CLIENT_SECRET")
NAVER_REDIRECT_URI = os.getenv("NAVER_REDIRECT_URI", "http://32.237.53.49:8000/auth/naver/callback")

@router.get("/naver/login")
def naver_login():
    if not NAVER_CLIENT_ID:
        raise HTTPException(status_code=500, detail="서버 환경 변수(네이버 키)가 설정되지 않았습니다.")
        
    auth_url = f"https://nid.naver.com/oauth2.0/authorize?client_id={NAVER_CLIENT_ID}&redirect_uri={NAVER_REDIRECT_URI}&response_type=code&state=TEST"
    return RedirectResponse(url=auth_url)

# --- 2. 네이버 로그인 API ---
@router.get("/naver/callback")
def naver_callback(code: str, state: str, db: Session = Depends(get_db)):
    token_url = f"https://nid.naver.com/oauth2.0/token?grant_type=authorization_code&client_id={NAVER_CLIENT_ID}&client_secret={NAVER_CLIENT_SECRET}&code={code}&state={state}"
    access_token = requests.get(token_url).json().get("access_token")
    
    # 🌟 닉네임 가져오기 추가
    user_info = requests.get("https://openapi.naver.com/v1/nid/me", headers={"Authorization": f"Bearer {access_token}"}).json().get("response", {})
    social_id = str(user_info.get("id"))
    nickname = user_info.get("nickname", "네이버이웃") # 네이버 닉네임 추출

    user = db.query(User).filter(User.login_provider == "NAVER", User.social_id == social_id).first()

    if user:
        token = create_access_token({"sub": str(user.id), "email": user.email or "", "region_id": user.region_id})
        return RedirectResponse(url=f"{FRONTEND_URL}/login?token={token}")
    else:
        encoded_nickname = urllib.parse.quote(nickname)
        return RedirectResponse(url=f"{FRONTEND_URL}/signup?provider=NAVER&social_id={social_id}&nickname={encoded_nickname}")


# --- 3. 소셜 가입자 전용 회원가입 처리 API ---
class SocialUserCreate(BaseModel):
    login_provider: str
    social_id: str
    region_id: int
    nickname: str # 🌟 프론트엔드에서 받을 닉네임

@router.post("/social/signup")
def social_signup(user_in: SocialUserCreate, db: Session = Depends(get_db)):
    existing = db.query(User).filter(User.login_provider == user_in.login_provider, User.social_id == user_in.social_id).first()
    if existing:
        raise HTTPException(status_code=400, detail="이미 가입된 소셜 계정입니다.")

    new_user = User(
        login_provider=user_in.login_provider,
        social_id=user_in.social_id,
        region_id=user_in.region_id,
        nickname=user_in.nickname # 🌟 DB 저장
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    token = create_access_token({"sub": str(new_user.id), "email": "", "region_id": new_user.region_id})
    return {"access_token": token, "token_type": "bearer"}
