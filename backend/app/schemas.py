from datetime import datetime
from pydantic import BaseModel, Field, field_validator, model_validator
from typing import Literal
from typing import Optional, List
from app.passwords import validate_password

# 회원가입 요청 데이터
class UserCreate(BaseModel):
    email: str
    password: str
    region_id: int
    nickname: str

    @field_validator("password")
    @classmethod
    def strong_password(cls, value):
        return validate_password(value)

# 로그인 요청 데이터
class UserLogin(BaseModel):
    email: str
    password: str

# 회원가입 성공 응답 데이터
class UserResponse(BaseModel):
    id: int
    email: str
    region_id: int
    total_point: int
    is_admin: bool # 🌟 이 줄이 없으면 프론트에서 절대 버튼이 안 뜹니다!
    nickname: Optional[str] = None
    nickname_updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True

# 로그인 성공 시 발급할 토큰 데이터
class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"

class PlainTextInput(BaseModel):
    @field_validator("title", "content", check_fields=False)
    @classmethod
    def plain_text(cls, value):
        if value is None:
            return value
        value = value.strip()
        if not value or len(value) > 20000:
            raise ValueError("내용은 1~20000자로 입력해 주세요.")
        from html import unescape
        decoded = unescape(value)
        if "<" in decoded or ">" in decoded:
            raise ValueError("HTML 태그는 입력할 수 없습니다. 일반 텍스트를 사용해 주세요.")
        return value

# 게시글 작성 요청 데이터
class PostCreate(PlainTextInput):
    title: str
    content: str
    post_type: Literal["GENERAL", "ISSUE"] = "GENERAL" # ▼ 추가: 작성 시 타입 받기 (기본값 GENERAL 설정)
    is_notice: Optional[bool] = False # 👈 글 작성 시 공지 여부 추가
    is_anonymous: Optional[bool] = False

# 게시글 수정 데이터 (기존 유지)
class PostUpdate(PlainTextInput):
    title: Optional[str] = None
    content: Optional[str] = None

# 게시글 응답 데이터
class PostResponse(BaseModel):
    id: int
    title: str
    content: str
    user_id: int
    region_id: int
    region_name: Optional[str] = None
    like_count: int = 0
    scrap_count: int = 0
    comment_count: int = 0
    image_url: Optional[str] = None
    post_type: str                      
    issue_status: Optional[str] = None  
    created_at: datetime
    updated_at: Optional[datetime] = None
    author_nickname: Optional[str] = None

    admin_memo: Optional[str] = None
    is_notice: bool = False 
    
    # 🌟 팀원 피드백 반영: 기본값 False 추가
    author_is_admin: bool = False 

    class Config:
        from_attributes = True

# 기존 PostResponse 모델 아래에 추가하세요.

class CommentCreate(PlainTextInput):
    content: str
    is_anonymous: Optional[bool] = False

class CommentResponse(BaseModel):
    id: int
    content: str
    post_id: int
    user_id: int
    created_at: datetime
    author_nickname: Optional[str] = None

    class Config:
        from_attributes = True

ServiceCategory = Literal["ENVIRONMENT", "ANIMAL", "CARE", "EDUCATION", "CULTURE", "SAFETY", "RURAL", "OTHER"]


class ActivityPlace(BaseModel):
    location_address: Optional[str] = Field(default=None, max_length=300)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180, allow_inf_nan=False)

    @model_validator(mode="after")
    def coordinate_pair(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("위도와 경도를 함께 지정해 주세요.")
        return self


class VolunteerCreate(ActivityPlace):
    service_category: ServiceCategory = "OTHER"
    title: str
    content: str
    location: str
    capacity: int = Field(gt=0, le=100000)
    activity_type: str = "COMMUNITY" # 기본값은 주민 활동
    reward_point: int = Field(default=0, ge=0, le=1000000000)
    start_date: datetime # 👈 추가
    end_date: datetime   # 👈 추가
    issue_id: Optional[int] = None

class VolunteerUpdate(ActivityPlace):
    service_category: Optional[ServiceCategory] = None
    title: Optional[str] = None
    content: Optional[str] = None
    location: Optional[str] = None
    capacity: Optional[int] = Field(default=None, gt=0, le=100000)
    start_date: Optional[datetime] = None # 👈 추가
    end_date: Optional[datetime] = None   # 👈 추가

class VolunteerResponse(ActivityPlace):
    service_category: ServiceCategory = "OTHER"
    id: int
    title: str
    content: str
    location: str
    capacity: int = Field(gt=0, le=100000)
    activity_type: str
    reward_point: int
    status: str
    user_id: int
    region_id: int
    start_date: datetime # 👈 추가
    end_date: datetime   # 👈 추가
    created_at: datetime
    app_count: int = 0
    issue_id: Optional[int] = None

    class Config:
        from_attributes = True

class VolunteerApplicationResponse(BaseModel):
    id: int
    volunteer_id: int
    user_id: int
    status: str
    created_at: datetime

    class Config:
        from_attributes = True

# 봉사 인증 관련 스키마 추가
class VolunteerCertificationCreate(BaseModel):
    content: str
    image_url: str | None = None

class VolunteerCertificationResponse(BaseModel):
    id: int
    volunteer_id: int
    user_id: int
    content: str
    image_url: str | None
    status: str
    created_at: datetime

    class Config:
        from_attributes = True

class VolunteerListResponse(BaseModel):
    total_count: int
    total_pages: int
    current_page: int
    items: List[VolunteerResponse]

class ProductCreate(BaseModel):
    name: str
    description: str
    price: int = Field(gt=0, le=1000000000)
    image_url: Optional[str] = None
    category: str = "COUPON"

class ProductResponse(BaseModel):
    id: int
    name: str
    description: str
    price: int = Field(gt=0, le=1000000000)
    image_url: Optional[str] = None
    category: str
    created_at: datetime

    class Config:
        from_attributes = True

# app/schemas.py
class PostListResponse(BaseModel):
    total_count: int
    total_pages: int
    current_page: int
    page_size: int
    items: List[PostResponse]

# 닉네임 변경
class NicknameUpdateRequest(BaseModel):
    nickname: str = Field(..., min_length=2, max_length=15, description="변경할 닉네임 (2~15자)")
