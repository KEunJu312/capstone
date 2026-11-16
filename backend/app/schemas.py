from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo
from pydantic_core import PydanticCustomError
from pydantic import BaseModel, Field, field_validator, model_validator, ConfigDict, StringConstraints
from typing import Annotated, Literal
from typing import Optional, List
from app.passwords import validate_password

NonBlankText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]

# Normalize identity once for signup and login; validate bcrypt's byte limit.
class UserLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=72)

    @field_validator('email', mode='before')
    @classmethod
    def normalize_email(cls, value):
        import re
        if not isinstance(value, str):
            raise ValueError('이메일을 입력해 주세요.')
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+", value):
            raise ValueError('올바른 이메일을 입력해 주세요.')
        return value

    @field_validator('password')
    @classmethod
    def password_bytes(cls, value):
        if any(ord(c) < 32 or ord(c) == 127 or 0xD800 <= ord(c) <= 0xDFFF for c in value):
            raise ValueError('비밀번호에 제어 문자를 사용할 수 없습니다.')
        if len(value.encode('utf-8')) > 72:
            raise ValueError('비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.')
        return value


class UserCreate(UserLogin):
    password: str = Field(min_length=10, max_length=20)
    region_id: int = Field(gt=0)
    nickname: str = Field(min_length=2, max_length=15)

    @field_validator("password")
    @classmethod
    def strong_password(cls, value):
        return validate_password(value)

    @field_validator('nickname', mode='before')
    @classmethod
    def trim_nickname(cls, value):
        return value.strip() if isinstance(value, str) else value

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
        if any((ord(c) < 32 and c not in "\n\r\t") or 0xD800 <= ord(c) <= 0xDFFF for c in value):
            raise ValueError("내용에 지원하지 않는 제어 문자가 있습니다.")
        from html import unescape
        decoded = unescape(value)
        if "<" in decoded or ">" in decoded:
            raise ValueError("HTML 태그는 입력할 수 없습니다. 일반 텍스트를 사용해 주세요.")
        return value

class IssueBriefFields(PlainTextInput):
    location: str = Field(min_length=1, max_length=200)
    observed_on: date
    affected: str = Field(default="", max_length=1000)
    desired_change: str = Field(default="", max_length=2000)
    success_criterion: str = Field(default="", max_length=1000)

    @field_validator("location", "affected", "desired_change", "success_criterion", mode="before")
    @classmethod
    def clean_brief_text(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("location", "affected", "desired_change", "success_criterion")
    @classmethod
    def plain_brief_text(cls, value):
        return PlainTextInput.plain_text(value) if value else value

    @field_validator("observed_on")
    @classmethod
    def not_future(cls, value):
        if value > datetime.now(ZoneInfo("Asia/Seoul")).date():
            raise PydanticCustomError("issue_future_date", "발생·확인 날짜를 확인해 주세요. 오늘 이후 날짜는 선택할 수 없습니다.")
        return value


# 게시글 작성 요청 데이터
class PostCreate(PlainTextInput):
    title: str
    content: str
    post_type: Literal["GENERAL", "ISSUE"] = "GENERAL" # ▼ 추가: 작성 시 타입 받기 (기본값 GENERAL 설정)
    is_notice: Optional[bool] = False # 👈 글 작성 시 공지 여부 추가
    is_anonymous: Optional[bool] = False
    issue_brief: IssueBriefFields | None = None

    @model_validator(mode="after")
    def validate_issue_brief_category(self):
        is_issue = self.post_type == "ISSUE" and not self.is_notice
        if not is_issue and self.issue_brief is not None:
            raise PydanticCustomError("issue_brief_not_allowed", "문제 정보는 생활 의견에만 입력할 수 있습니다.")
        return self

# 게시글 수정 데이터 (기존 유지)
class PostUpdate(PlainTextInput):
    title: Optional[str] = None
    content: Optional[str] = None

# 게시글 응답 데이터
class PostResponse(BaseModel):
    id: int
    title: str
    content: str
    user_id: Optional[int] = None
    is_anonymous: Optional[bool] = False
    is_owner: bool = False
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

    @model_validator(mode="after")
    def protect_anonymous_author(self):
        if self.is_anonymous:
            self.user_id = None
            self.author_nickname = "익명 주민"
            if hasattr(self, "author_is_admin"):
                self.author_is_admin = False
            if hasattr(self, "author_profile_image_url"):
                self.author_profile_image_url = None
        return self

    class Config:
        from_attributes = True

class PostDetailResponse(PostResponse):
    author_profile_image_url: Optional[str] = None


# 기존 PostResponse 모델 아래에 추가하세요.

class CommentCreate(PlainTextInput):
    content: str = Field(min_length=1, max_length=1000)
    is_anonymous: Optional[bool] = False
    parent_id: Optional[int] = Field(default=None, gt=0)

class CommentResponse(BaseModel):
    id: int
    content: str
    post_id: int
    user_id: Optional[int] = None
    is_anonymous: Optional[bool] = False
    is_owner: bool = False
    created_at: datetime
    author_nickname: Optional[str] = None
    author_profile_image_url: Optional[str] = None
    parent_id: Optional[int] = None
    reply_to: Optional[str] = None
    deleted: bool = False

    @model_validator(mode="after")
    def protect_anonymous_author(self):
        if self.is_anonymous:
            self.user_id = None
            self.author_nickname = "익명 주민"
        return self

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


class ActivityDates(BaseModel):
    @field_validator('start_date', 'end_date', mode='before', check_fields=False)
    @classmethod
    def reject_numeric_dates(cls, value):
        if value is not None and not isinstance(value, (str, datetime)):
            raise ValueError('ISO 날짜 문자열을 입력해 주세요.')
        if isinstance(value, str):
            import re
            if not re.match(r'^\d{4}-\d{2}-\d{2}[Tt ]', value):
                raise ValueError('날짜와 시간을 ISO 형식으로 입력해 주세요.')
        return value

    @field_validator('start_date', 'end_date', check_fields=False)
    @classmethod
    def utc_dates(cls, value):
        if value is not None and value.tzinfo is not None:
            return value.astimezone(timezone.utc).replace(tzinfo=None)
        return value

    @model_validator(mode='after')
    def date_order(self):
        start, end = self.start_date, self.end_date
        if start is not None and end is not None and start >= end:
            raise ValueError('종료일은 시작일 이후여야 합니다.')
        return self


class ActivityRewardApproval(BaseModel):
    expected_minutes: int = Field(ge=30, le=480)
    review_note: NonBlankText = Field(max_length=500)
    public_benefit_confirmed: Literal[True]
    safety_confirmed: Literal[True]
    budget_confirmed: Literal[True]


class VolunteerCreate(ActivityPlace, ActivityDates):
    service_category: ServiceCategory = "OTHER"
    title: NonBlankText
    content: NonBlankText
    location: NonBlankText
    capacity: int = Field(gt=0, le=100000)
    activity_type: Literal["COMMUNITY", "OFFICIAL"] = "COMMUNITY"
    expected_minutes: int = Field(default=60, ge=30, le=480)
    reward_approval: Optional[ActivityRewardApproval] = None
    reward_point: int = Field(default=0, ge=0, le=1000000000)
    start_date: datetime # 👈 추가
    end_date: datetime   # 👈 추가
    issue_id: Optional[int] = None

class VolunteerUpdate(ActivityPlace, ActivityDates):
    expected_minutes: Optional[int] = Field(default=None, ge=30, le=480)
    service_category: Optional[ServiceCategory] = None
    title: Optional[NonBlankText] = None
    content: Optional[NonBlankText] = None
    location: Optional[NonBlankText] = None
    capacity: Optional[int] = Field(default=None, gt=0, le=100000)
    start_date: Optional[datetime] = None # 👈 추가
    end_date: Optional[datetime] = None   # 👈 추가

class VolunteerResponse(ActivityPlace):
    reward_policy: str = "LEGACY"
    expected_minutes: Optional[int] = None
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

class VolunteerDetailResponse(VolunteerResponse):
    reward_budget: int = 0
    reward_spent: int = 0
    reward_review_note: Optional[str] = None
    reward_budget_summary: Optional[dict] = None
    author_nickname: str = "동네 이웃"
    author_profile_image_url: Optional[str] = None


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
    activity_started_at: Optional[datetime] = None
    activity_ended_at: Optional[datetime] = None
    break_minutes: int = 0
    awarded_points: Optional[int] = None
    id: int
    volunteer_id: int
    user_id: int
    content: str
    image_url: str | None
    status: str
    created_at: datetime
    revision: int = 1
    updated_at: Optional[datetime] = None
    reject_reason: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    resubmission_deadline: Optional[datetime] = None

    class Config:
        from_attributes = True

class VolunteerListResponse(BaseModel):
    total_count: int
    total_pages: int
    current_page: int
    items: List[VolunteerResponse]

class ProductCreate(BaseModel):
    name: NonBlankText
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
