import os
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from jose import jwt, JWTError # JWT 라이브러리 (오류 나면 pip install python-jose 설치 필요)

from app.database import get_db
from app.models import User

from dotenv import load_dotenv

# 🌟 주의: 아래 SECRET_KEY와 ALGORITHM은 app/security.py 에 있는 값과 똑같이 맞춰야 합니다!
# security.py에서 직접 import 해오셔도 됩니다. (예: from app.security import SECRET_KEY, ALGORITHM)
SECRET_KEY = os.getenv("SECRET_KEY") # 실제 사용 중인 시크릿 키로 변경하세요!
ALGORITHM = "HS256"

# 프론트엔드가 헤더에 담아 보낸 토큰을 빼오는 역할
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

# 1. 현재 로그인한 일반 유저 정보를 가져오는 함수
def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="로그인이 필요하거나 토큰이 만료되었습니다.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        # 토큰 해독
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    # DB에서 유저 찾기
    user = db.query(User).filter(User.id == int(user_id)).first()
    if user is None:
        raise credentials_exception
    
    return user

# 🌟 나중에 관리자 이메일을 바꿀 때는 아래 변수 값만 수정하시면 됩니다!
ADMIN_EMAIL = "admin@test.com"

# 2. 현재 로그인한 유저가 '관리자'인지 확인하는 함수
def get_current_admin(current_user: User = Depends(get_current_user)):
    # 🌟 하드코딩 제거: ADMIN_EMAIL 변수를 바라보도록 수정
    if not current_user.is_admin and current_user.email != ADMIN_EMAIL: 
        raise HTTPException(status_code=403, detail="관리자 권한이 없습니다.")
    return current_user