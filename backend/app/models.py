from datetime import datetime
from sqlalchemy import Column, Integer, String, Boolean, Text, ForeignKey, DateTime, Date, UniqueConstraint, Float, Index, JSON, CheckConstraint
from sqlalchemy.orm import relationship
from app.database import Base
import pytz


class IssueReviewVersion(Base):
    __tablename__ = "issue_review_versions"
    id = Column(Integer, primary_key=True)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True)
    revision = Column(Integer, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    editor_role = Column(String(20), nullable=False)
    fingerprint = Column(String(64), nullable=False)
    payload = Column(JSON, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    __table_args__ = (UniqueConstraint("post_id", "revision", name="uq_issue_review_revision"),)


class IssueOutcome(Base):
    __tablename__ = "issue_outcomes"
    id = Column(Integer, primary_key=True)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    result = Column(String(20), nullable=False)
    action = Column(Text, nullable=False)
    before = Column(Text, nullable=False)
    after = Column(Text, nullable=False)
    observed_on = Column(Date, nullable=False)
    next_check_on = Column(Date, nullable=True)
    volunteer_id = Column(Integer, ForeignKey("volunteers.id", ondelete="SET NULL"), nullable=True)
    evidence_url = Column(String(2000), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class IssueOutcomeCheck(Base):
    __tablename__ = "issue_outcome_checks"
    id = Column(Integer, primary_key=True)
    outcome_id = Column(Integer, ForeignKey("issue_outcomes.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    result = Column(String(20), nullable=False)
    content = Column(Text, nullable=False)
    observed_on = Column(Date, nullable=False)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    review_status = Column(String(20), nullable=True)
    review_note = Column(Text, nullable=True)
    reviewed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    __table_args__ = (UniqueConstraint("outcome_id", "user_id", name="uq_issue_outcome_checker"),)


class IssueBrief(Base):
    __tablename__ = "issue_briefs"
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True)
    location = Column(String(200), nullable=False)
    observed_on = Column(Date, nullable=False)
    affected = Column(Text, nullable=False)
    desired_change = Column(Text, nullable=False)
    success_criterion = Column(Text, nullable=False, default="", server_default="")
    revision = Column(Integer, nullable=False)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class IssueContribution(Base):
    __tablename__ = "issue_contributions"
    __table_args__ = (UniqueConstraint("post_id", "user_id", "kind", name="uq_issue_contribution_account_kind"),)
    id = Column(Integer, primary_key=True)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    kind = Column(String(20), nullable=False)
    content = Column(Text, nullable=False)
    observed_on = Column(Date, nullable=True)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)


# app/models.py 내 User 클래스 수정
class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=True)
    # Provider addresses identify a contact, never an account to merge or recover.
    social_email = Column(String(254), nullable=True)
    password = Column(String, nullable=True)
    region_id = Column(Integer, ForeignKey("regions.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    total_point = Column(Integer, default=0) 
    nickname = Column(String, nullable=True)
    profile_image_url = Column(String, nullable=True)
    pet_appearance = Column(Integer, nullable=True)
    
    # 🌟 [추가] 마지막 닉네임 변경 일시 (30일 제한 계산용)
    nickname_updated_at = Column(DateTime, nullable=True)
    phone_number = Column(String(32), nullable=True)
    country = Column(String(2), nullable=False, default="KR", server_default="KR")
    phone_verified_at = Column(DateTime, nullable=True)
    email_verified_at = Column(DateTime, nullable=True)
    identity_reference_hash = Column(String(64), nullable=True)
    identity_verification_method = Column(String(20), nullable=True)
    session_version = Column(Integer, nullable=False, default=0, server_default="0")
    residence_verified_at = Column(DateTime, nullable=True)
    residence_region_id = Column(Integer, nullable=True)
    consented_at = Column(DateTime, nullable=True)
    consent_version = Column(String(32), nullable=True)
    location_consent_version = Column(String(32), nullable=True)

    login_provider = Column(String, default="LOCAL", nullable=False)
    social_id = Column(String, unique=True, index=True, nullable=True)
    is_admin = Column(Boolean, default=False, nullable=False)
    staff_role = Column(String(20), nullable=False, default="RESIDENT", server_default="RESIDENT")
    interests = Column(JSON, nullable=False, default=list, server_default="[]")
    analytics_opt_in = Column(Boolean, nullable=False, default=False, server_default="false")

    __table_args__ = (
        CheckConstraint("pet_appearance BETWEEN 0 AND 3", name="ck_users_pet_appearance"),
        CheckConstraint("staff_role IN ('RESIDENT','MODERATOR','COORDINATOR','SUPPORT','ANALYST','SHOP_MANAGER')", name="ck_users_staff_role"),
        Index("uq_users_identity_reference_hash", "identity_reference_hash", unique=True),
        Index("uq_users_verified_phone", "phone_number", unique=True,
              postgresql_where=phone_verified_at.isnot(None), sqlite_where=phone_verified_at.isnot(None)),
    )

    region = relationship("Region", back_populates="users")
    posts = relationship("Post", back_populates="author", cascade="all, delete-orphan")

    @property
    def email_from_social(self):
        return self.login_provider == "NAVER" and bool(self.social_email)

    @property
    def display_email(self):
        return self.social_email if self.email_from_social else self.email
    
class Region(Base):
    __tablename__ = "regions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)

    users = relationship("User", back_populates="region")
    posts = relationship("Post", back_populates="region")


class Post(Base):
    __tablename__ = "posts"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    image_url = Column(String, nullable=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    region_id = Column(Integer, ForeignKey("regions.id"), nullable=False)
    
    admin_memo = Column(String, nullable=True)

    # ▼ 새로 추가할 두 개의 컬럼 ▼
    post_type = Column(String, default="GENERAL") # GENERAL(동네 이야기) 또는 ISSUE(생활 의견)
    issue_status = Column(String, nullable=True)  # REVIEW(검토 중), PARTICIPATING(주민 참여 중), RESOLVED(해결됨)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=True)

    author = relationship("User", back_populates="posts")
    region = relationship("Region", back_populates="posts")
    comments = relationship("Comment", back_populates="post", cascade="all, delete-orphan")
    likes = relationship("PostLike", back_populates="post", cascade="all, delete-orphan")
    
    is_notice = Column(Boolean, default=False)

    is_anonymous = Column(Boolean, default=False)

    # 🌟 추가: 작성자가 관리자인지 확인하는 속성
    @property
    def author_is_admin(self) -> bool:
        return self.author.is_admin if self.author else False

    @property
    def region_name(self):
        return self.region.name if self.region else None


class Comment(Base):
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, index=True)
    content = Column(Text, nullable=False)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    post = relationship("Post", back_populates="comments")
    author = relationship("User")

    is_anonymous = Column(Boolean, default=False)
    parent_id = Column(Integer, ForeignKey("comments.id", ondelete="SET NULL"), index=True)
    deleted = Column(Boolean, nullable=False, default=False, server_default="false")
    __table_args__ = (Index("ix_comments_post_created", "post_id", "created_at", "id"),)


class PostLike(Base):
    __tablename__ = "post_likes"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    post = relationship("Post", back_populates="likes")
    user = relationship("User")

    __table_args__ = (UniqueConstraint("post_id", "user_id", name="uix_post_user_like"),)


# 기존 코드 맨 아래에 추가

class Volunteer(Base):
    __tablename__ = "volunteers"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    content = Column(Text, nullable=False)
    location = Column(String, nullable=False)
    service_category = Column(String(24), nullable=False, default="OTHER", server_default="OTHER")
    location_address = Column(String(300), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    capacity = Column(Integer, nullable=False)
    start_date = Column(DateTime, nullable=False)
    end_date = Column(DateTime, nullable=False)
    
    # 추가된 컬럼: COMMUNITY(주민 활동), OFFICIAL(공식 활동)
    activity_type = Column(String, default="COMMUNITY") 
    
    reward_point = Column(Integer, default=0)
    reward_policy = Column(String(16), nullable=False, default="LEGACY", server_default="LEGACY")
    expected_minutes = Column(Integer, nullable=True)
    reward_budget = Column(Integer, nullable=False, default=0, server_default="0")
    reward_spent = Column(Integer, nullable=False, default=0, server_default="0")
    reward_review_note = Column(String(500), nullable=True)
    reward_approved_at = Column(DateTime, nullable=True)
    reward_approved_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status = Column(String, default="RECRUITING")
    
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    region_id = Column(Integer, ForeignKey("regions.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    author = relationship("User", foreign_keys=[user_id])
    region = relationship("Region")
    applications = relationship("VolunteerApplication", back_populates="volunteer", cascade="all, delete-orphan")
    issue_id = Column(Integer, nullable=True)

class VolunteerApplication(Base):
    __tablename__ = "volunteer_applications"

    id = Column(Integer, primary_key=True, index=True)
    volunteer_id = Column(Integer, ForeignKey("volunteers.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    status = Column(String, default="APPLIED") # APPLIED(신청완료), APPROVED(승인됨), REJECTED(거절됨)
    created_at = Column(DateTime, default=datetime.utcnow)

    volunteer = relationship("Volunteer", back_populates="applications")
    user = relationship("User")

    # 한 명이 한 봉사에 중복 신청하지 못하도록 방지
    __table_args__ = (UniqueConstraint("volunteer_id", "user_id", name="uix_vol_user_app"),)

class PointHistory(Base):
    __tablename__ = "point_histories"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    amount = Column(Integer, nullable=False) # 지급된 포인트 양
    description = Column(String, nullable=False) # 지급 사유
    created_at = Column(DateTime, default=datetime.utcnow)

class VolunteerCertification(Base):
    __tablename__ = "volunteer_certifications"

    id = Column(Integer, primary_key=True, index=True)
    volunteer_id = Column(Integer, ForeignKey("volunteers.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    content = Column(Text, nullable=False) # 활동 소감/인증 내용
    image_url = Column(String, nullable=True) # 나중에 사진 연동을 위해 컬럼만 우선 생성
    status = Column(String, default="PENDING") # PENDING(대기중), APPROVED(승인됨), REJECTED(반려)
    created_at = Column(DateTime, default=datetime.utcnow)
    reject_reason = Column(String, nullable=True)
    revision = Column(Integer, nullable=False, default=1, server_default="1")
    updated_at = Column(DateTime, nullable=True)
    reward_processed = Column(Boolean, nullable=False, default=False, server_default="false")
    reviewed_at = Column(DateTime, nullable=True)
    resubmission_deadline = Column(DateTime, nullable=True)
    activity_started_at = Column(DateTime, nullable=True)
    activity_ended_at = Column(DateTime, nullable=True)
    break_minutes = Column(Integer, nullable=False, default=0, server_default="0")
    awarded_points = Column(Integer, nullable=True)

    volunteer = relationship("Volunteer")
    user = relationship("User")

    # 한 명이 한 봉사에 한 번만 인증 가능하도록 제한
    __table_args__ = (UniqueConstraint("volunteer_id", "user_id", name="uix_vol_user_cert"),
                     Index("ix_certification_user_time", "user_id", "activity_started_at", "activity_ended_at"))

# 상점 상품 테이블
class Product(Base):
    __tablename__ = "products"
    
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, index=True)
    description = Column(String)
    price = Column(Integer)
    image_url = Column(String, nullable=True)   # 👈 이 줄이 반드시 있어야 해!
    category = Column(String, default="COUPON") # 👈 이 줄도 반드시 있어야 해!
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

# 쿠폰(상품 교환 내역) 테이블
class Purchase(Base):
    __tablename__ = "purchases"
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))
    product_id = Column(Integer, ForeignKey("products.id"))
    created_at = Column(DateTime, default=datetime.utcnow)
    is_used = Column(Boolean, default=False) # 실제 사용(교환) 완료 여부
    # 👇 아래 두 줄을 추가합니다. (DB 구조 변경 후 재생성 또는 마이그레이션 필요)
    total_amount = Column(Integer, default=0)       # 총 발행 금액 (예: 100000)
    remaining_balance = Column(Integer, default=0)  # 현재 남은 잔액

class PrivateMessage(Base):
    __tablename__ = "private_messages"
    id = Column(Integer, primary_key=True)
    sender_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    recipient_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    sender_name = Column(String(100), nullable=False)
    recipient_name = Column(String(100), nullable=False)
    is_anonymous = Column(Boolean, nullable=False, default=False)
    content = Column(String(2000), nullable=False)
    request_key = Column(String(36), nullable=False)
    request_hash = Column(String(64), nullable=False)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    __table_args__ = (
        UniqueConstraint("sender_id", "request_key", name="uq_message_sender_request"),
        CheckConstraint("sender_id <> recipient_id", name="ck_message_different_users"),
        Index("ix_message_recipient_created", "recipient_id", "created_at", "id"),
        Index("ix_message_sender_created", "sender_id", "created_at", "id"),
    )


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, index=True) # 알림을 받을 유저 ID
    message = Column(String)              # 알림 내용
    is_read = Column(Boolean, default=False) # 읽음 여부
    created_at = Column(DateTime, default=datetime.utcnow)

    link = Column(String, nullable=True)
    dedupe_key = Column(String(160), nullable=True, unique=True)

# (기존 코드들 유지)

class IssueHistory(Base):
    __tablename__ = "issue_histories"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, index=True)    # 어떤 게시글의 이력인지
    status = Column(String)                  # 변경된 상태
    admin_memo = Column(String, nullable=True) # 당시 관리자가 남긴 메모
    created_at = Column(DateTime, default=datetime.utcnow) # 변경된 시간

class Report(Base):
    __tablename__ = "reports"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, index=True)     # 신고된 게시글 ID
    user_id = Column(Integer, index=True)     # 신고한 유저 ID
    reason = Column(String)                   # 신고 사유 (예: 욕설/비방, 광고 등)
    created_at = Column(DateTime, default=datetime.utcnow)

    # 🌟 [추가] 신고 처리 상태 및 이력
    status = Column(String, default="PENDING") # PENDING(대기중), RESOLVED(삭제완료), REJECTED(반려됨)
    admin_memo = Column(String, nullable=True) # 관리자가 처리한 사유
    processed_at = Column(DateTime, nullable=True) # 처리 일시

class IssueFollow(Base):
    __tablename__ = "issue_follows"
    __table_args__ = (UniqueConstraint("user_id", "post_id", name="uq_issue_follow_user_post"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, index=True, nullable=False)  # 팔로우한 유저
    post_id = Column(Integer, index=True, nullable=False)  # 팔로우 대상 게시글(이슈)
    created_at = Column(DateTime, default=datetime.utcnow)
    reminder_opt_in = Column(Boolean, nullable=False, default=False, server_default="false")

def get_kst_now():
    return datetime.now(pytz.timezone('Asia/Seoul'))


class DailyMission(Base):
    __tablename__ = "daily_missions"
    __table_args__ = (UniqueConstraint("mission_date", name="uq_daily_mission_date"),)

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    description = Column(String, nullable=False)
    reward_points = Column(Integer, default=20)
    mission_date = Column(String, index=True, nullable=False) # "2026-09-22"
    scheduled_publish_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=get_kst_now)

class MissionVerification(Base):
    __tablename__ = "mission_verifications"

    id = Column(Integer, primary_key=True, index=True)
    mission_id = Column(Integer, ForeignKey("daily_missions.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    photo_url = Column(String, nullable=False)
    mission_date = Column(String, nullable=False) # "2026-09-22"
    submitted_at = Column(DateTime, default=get_kst_now)
    status = Column(String, default="PENDING") # PENDING, APPROVED, REJECTED
    reviewed_at = Column(DateTime, nullable=True)
    reviewed_by = Column(Integer, ForeignKey("users.id"), nullable=True) # 관리자 ID
    reject_reason = Column(String, nullable=True)

    # 🌟 동일 유저가 같은 날, 같은 미션을 여러 번 제출하지 못하도록 DB 단 차단
    __table_args__ = (
        UniqueConstraint('user_id', 'mission_id', 'mission_date', name='uq_user_mission_date'),
    )

class PointLog(Base):
    __tablename__ = "point_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"))  # 유저 연결
    amount = Column(Integer)                           # 획득 시 양수(+), 사용 시 음수(-)
    description = Column(String)                       # "쓰레기 줍기 보상", "상점 사용" 등
    created_at = Column(DateTime, default=datetime.utcnow)



class NewsArticle(Base):
    """Provider-neutral news cache, partitioned by configured region query."""
    __tablename__ = "news_articles"
    id = Column(Integer, primary_key=True)
    query = Column(String(200), nullable=False, index=True)
    link = Column(Text, nullable=False)
    link_hash = Column(String(64), nullable=False)
    title = Column(Text, nullable=False)
    published_at = Column(DateTime(timezone=True), nullable=False)
    fetched_at = Column(DateTime(timezone=True), nullable=False)
    edition_date = Column(Date, nullable=True, index=True)
    description = Column(Text, nullable=False, default="", server_default="")
    __table_args__ = (UniqueConstraint("query", "link_hash", name="uq_news_query_link"),)


class NewsSyncRun(Base):
    __tablename__ = 'news_sync_runs'
    run_date = Column(String(10), primary_key=True)
    completed_at = Column(DateTime(timezone=True), nullable=False)


class AccountChallenge(Base):
    __tablename__ = "account_challenges"
    id = Column(String(64), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    target_hash = Column(String(64), nullable=False, index=True)
    request_hash = Column(String(64), nullable=False, index=True)
    purpose = Column(String(24), nullable=False)
    code_hash = Column(String(64), nullable=False)
    attempts = Column(Integer, nullable=False, default=0)
    expires_at = Column(DateTime, nullable=False)
    consumed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    context = Column(JSON, nullable=True)


class UserPreference(Base):
    __tablename__ = "user_preferences"
    owner_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    target_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    blocked = Column(Boolean, nullable=False, default=False)
    hidden = Column(Boolean, nullable=False, default=False)


class PlatformNotice(Base):
    __tablename__ = "platform_notices"
    id = Column(Integer, primary_key=True)
    title = Column(String(200), nullable=False)
    content = Column(Text, nullable=False)
    pinned = Column(Boolean, nullable=False, default=False)
    author_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class SupportTicket(Base):
    __tablename__ = "support_tickets"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(32), nullable=False)
    title = Column(String(200), nullable=False)
    content = Column(Text, nullable=False)
    status = Column(String(16), nullable=False, default="OPEN")
    user_read_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class SupportReply(Base):
    __tablename__ = "support_replies"
    id = Column(Integer, primary_key=True)
    ticket_id = Column(Integer, ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False, index=True)
    author_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class AuthGrant(Base):
    """Short-lived, single-use OAuth credentials; only hashes are persisted."""
    __tablename__ = 'auth_grants'
    token_hash = Column(String(64), primary_key=True)
    purpose = Column(String(16), nullable=False)
    browser_hash = Column(String(64), nullable=False)
    payload = Column(Text, nullable=False)
    expires_at = Column(DateTime, nullable=False, index=True)


class IdempotencyRecord(Base):
    __tablename__ = 'idempotency_records'
    user_id = Column(Integer, ForeignKey('users.id'), primary_key=True)
    key = Column(String(128), primary_key=True)
    request_hash = Column(String(64), nullable=False)
    response_json = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class Withdrawal(Base):
    __tablename__ = "withdrawals"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, nullable=False)
    account_label = Column(String(300), nullable=False)
    login_provider = Column(String(16), nullable=False)
    email_hash = Column(String(64), nullable=True, index=True)
    social_hash = Column(String(64), nullable=True, index=True)
    identity_hash = Column(String(64), nullable=True, index=True)
    reason = Column(String(24), nullable=False)
    detail = Column(String(500), nullable=False, default="")
    withdrawn_at = Column(DateTime, nullable=False)
    rejoin_available_at = Column(DateTime, nullable=False, index=True)


class SecurityWindow(Base):
    __tablename__ = "security_windows"
    key = Column(String(64), primary_key=True)
    count = Column(Integer, nullable=False)
    expires_at = Column(DateTime, nullable=False, index=True)


class NewsFeedback(Base):
    __tablename__ = "news_feedback"
    article_id = Column(Integer, ForeignKey("news_articles.id", ondelete="CASCADE"), primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    region_id = Column(Integer, ForeignKey("regions.id"), nullable=False)
    reaction = Column(String(20), nullable=False)
    analytics_allowed = Column(Boolean, nullable=False, default=False, server_default="false")
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    __table_args__ = (CheckConstraint("reaction IN ('INTERESTED','LESS','LIKE','DISLIKE')", name="ck_news_feedback_reaction"),
        Index("ix_news_feedback_region_updated", "region_id", "updated_at"), Index("ix_news_feedback_user", "user_id"))


class NewsComment(Base):
    __tablename__ = "news_comments"
    id = Column(Integer, primary_key=True)
    article_id = Column(Integer, ForeignKey("news_articles.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    region_id = Column(Integer, ForeignKey("regions.id"), nullable=False)
    content = Column(String(1000), nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    parent_id = Column(Integer, ForeignKey("news_comments.id", ondelete="SET NULL"), index=True)
    deleted = Column(Boolean, nullable=False, default=False, server_default="false")
    author = relationship("User")


class VolunteerComment(Base):
    __tablename__ = "volunteer_comments"
    id = Column(Integer, primary_key=True)
    volunteer_id = Column(Integer, ForeignKey("volunteers.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    content = Column(String(1000), nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    parent_id = Column(Integer, ForeignKey("volunteer_comments.id", ondelete="SET NULL"), index=True)
    deleted = Column(Boolean, nullable=False, default=False, server_default="false")
    author = relationship("User")


class NewsDailyStat(Base):
    """No account IDs or comment bodies; suppressed small regional samples stay NULL."""
    __tablename__ = "news_daily_stats"
    edition_date = Column(Date, primary_key=True)
    link_hash = Column(String(64), primary_key=True)
    source_region = Column(String(20), primary_key=True)
    participant_region = Column(String(20), primary_key=True)
    title = Column(Text, nullable=False)
    link = Column(Text, nullable=False)
    likes = Column(Integer)
    dislikes = Column(Integer)
    comments = Column(Integer)
    participants = Column(Integer)


class RoleAudit(Base):
    __tablename__ = "role_audits"
    id = Column(Integer, primary_key=True)
    actor_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    target_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    previous_role = Column(String(20), nullable=False)
    new_role = Column(String(20), nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow, index=True)


class PipelineJob(Base):
    __tablename__ = "pipeline_jobs"
    id = Column(Integer, primary_key=True)
    kind = Column(String(30), nullable=False)
    job_key = Column(String(100), nullable=False, unique=True)
    status = Column(String(20), nullable=False, default="PENDING")
    requested_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    attempts = Column(Integer, nullable=False, default=0)
    available_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    locked_until = Column(DateTime)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    completed_at = Column(DateTime)
    result_count = Column(Integer, nullable=False, default=0)
    error_code = Column(String(80))
    __table_args__ = (Index("ix_pipeline_ready", "status", "available_at"),
        CheckConstraint("status IN ('PENDING','RUNNING','SUCCEEDED','FAILED')", name="ck_pipeline_status"))


class ApiMetric(Base):
    __tablename__ = "api_metrics"
    hour = Column(DateTime, primary_key=True)
    method = Column(String(10), primary_key=True)
    route = Column(String(200), primary_key=True)
    status = Column(Integer, primary_key=True)
    count = Column(Integer, nullable=False)
    total_ms = Column(Float, nullable=False)
    max_ms = Column(Float, nullable=False)


class IssueSubmission(Base):
    __tablename__ = "issue_submissions"
    id = Column(Integer, primary_key=True)
    post_id = Column(Integer, ForeignKey("posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"))
    stage = Column(String(20), nullable=False)
    agency = Column(String(100), nullable=False)
    recorded_on = Column(Date, nullable=False)
    summary = Column(Text, nullable=False)
    created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
    __table_args__ = (CheckConstraint("stage IN ('SUBMITTED','RESPONDED','FOLLOW_UP')", name="ck_submission_stage"),)


# These access paths serve bounded lists, joins, and account deletion.
for _model, _columns in (
    (IssueReviewVersion, ("user_id",)), (IssueOutcome, ("user_id",)),
    (IssueOutcomeCheck, ("user_id",)), (IssueSubmission, ("user_id",)),
    (NewsArticle, ("query", "published_at", "id")),
):
    Index("ix_" + _model.__tablename__ + "_" + "_".join(_columns), *[_model.__table__.c[name] for name in _columns])
