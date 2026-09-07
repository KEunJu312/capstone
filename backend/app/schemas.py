from datetime import datetime
from pydantic import BaseModel

# 회원가입 요청 데이터
class UserCreate(BaseModel):
    email: str
    password: str
    region_id: int

# 로그인 요청 데이터
class UserLogin(BaseModel):
    email: str
    password: str

# 회원가입 성공 응답 데이터
class UserResponse(BaseModel):
    id: int
    email: str
    region_id: int
    created_at: datetime

    class Config:
        from_attributes = True

# 로그인 성공 시 발급할 토큰 데이터
class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"