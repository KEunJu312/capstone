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
        password_hash=hashed,
        region_id=user_in.region_id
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
    if not verify_password(user_in.password, user.password_hash):
        raise HTTPException(status_code=400, detail="이메일 또는 비밀번호가 올바르지 않습니다.")

    # 3. JWT 발급 (user_id, email, region_id 포함)
    token = create_access_token({
        "sub": str(user.id),
        "email": user.email,
        "region_id": user.region_id
    })

    return {"access_token": token, "token_type": "bearer"}