"""Account settings and single-use email verification. No development bypass codes."""
import hmac
import logging
import os
import re
import secrets
import smtplib
import ssl
from datetime import datetime, timedelta
from email.message import EmailMessage
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, UploadFile, File
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from app.database import get_db
from app.dependencies import get_current_admin
from app.models import AccountChallenge, User, UserPreference
from app.security import get_current_user, hash_password, verify_password, require_email_verified, RESIDENCE_VALID_DAYS
from app.account_flows import digest, POLICY_VERSION
from app.passwords import validate_password
from app.uploads import read_image, commit_submission, delete_profile_image
from app.identity import identity_ready, identity_config, identity_fingerprint, fetch_identity, signup_identity_ready
from app.services.community_dragon import dragon_points, dragon_stage

router = APIRouter(prefix="/account", tags=["Account"])


class PetAppearanceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    appearance: int | None = Field(ge=0, le=3, strict=True)


@router.get("/pet")
def get_pet_appearance(response: Response, user: User = Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store"
    return {"appearance": user.pet_appearance}


@router.put("/pet")
def set_pet_appearance(payload: PetAppearanceInput, response: Response,
                       user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    if payload.appearance is not None and payload.appearance > dragon_stage(dragon_points(db)):
        raise HTTPException(400, "아직 성장하지 않은 모습은 선택할 수 없습니다.")
    user.pet_appearance = payload.appearance
    db.commit()
    return {"appearance": user.pet_appearance}


class PasswordInput(BaseModel):
    new_password: str = Field(min_length=10, max_length=20)

    @field_validator("new_password")
    @classmethod
    def strong_password(cls, value):
        return validate_password(value)


class PasswordChange(PasswordInput):
    current_password: str = Field(min_length=1, max_length=256)


class ResetRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def email_format(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
            raise ValueError("이메일 형식을 확인해 주세요.")
        return value


class CodeInput(BaseModel):
    challenge_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    code: str = Field(pattern=r"^\d{6}$")


class ResetConfirm(PasswordInput, CodeInput):
    pass


class EmailRegistrationConfirm(ResetRequest, CodeInput):
    pass


class ProfileInput(BaseModel):
    phone_number: str | None = Field(default=None, max_length=32)
    country: Literal["KR"] = "KR"

    @field_validator("phone_number")
    @classmethod
    def phone_format(cls, value):
        if not value:
            return None
        value = re.sub(r"[\s-]", "", value)
        if not re.fullmatch(r"010\d{8}", value):
            raise ValueError("전화번호는 010으로 시작하는 11자리로 입력해 주세요.")
        return value


class PreferenceInput(BaseModel):
    blocked: bool = False
    hidden: bool = False


def email_ready():
    return bool(os.getenv("SMTP_HOST") and os.getenv("SMTP_FROM") and (not os.getenv("SMTP_USER") or os.getenv("SMTP_PASSWORD")))


def deliver(email, code):
    message = EmailMessage()
    message["From"] = os.environ["SMTP_FROM"]
    message["To"] = email
    message["Subject"] = "모여용 이메일 인증번호"
    message.set_content(f"인증번호: {code}\n5분 안에 입력해 주세요. 본인이 요청하지 않았다면 무시해 주세요.\n인증번호를 다른 사람에게 알려주지 마세요.")
    port = int(os.getenv("SMTP_PORT", "587"))
    connection = smtplib.SMTP_SSL(os.environ["SMTP_HOST"], port, timeout=5, context=ssl.create_default_context()) if port == 465 else smtplib.SMTP(os.environ["SMTP_HOST"], port, timeout=5)
    with connection as smtp:
        if port != 465:
            smtp.starttls(context=ssl.create_default_context())
        if os.getenv("SMTP_USER"):
            smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
        smtp.send_message(message)


def deliver_safely(email, code, challenge_id):
    try:
        deliver(email, code)
        return True
    except (OSError, smtplib.SMTPException, ValueError, KeyError):
        logging.getLogger(__name__).warning("verification_delivery_failed challenge=%s", challenge_id)
        return False


def issue_code(db, request, email, purpose, user, background):
    if not email_ready():
        raise HTTPException(503, "인증 메일 발송 설정이 완료되지 않았습니다. 관리자에게 문의해 주세요.")
    now = datetime.utcnow()
    target = digest(email.lower())
    ip = digest(request.client.host if request.client else "unknown")
    if db.bind.dialect.name == "postgresql":
        from sqlalchemy import text
        db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": int(target[:15], 16)})
    recent = db.query(AccountChallenge).filter(AccountChallenge.created_at > now - timedelta(hours=1))
    if recent.filter(AccountChallenge.target_hash == target).count() >= 5 or recent.filter(AccountChallenge.request_hash == ip).count() >= 20:
        raise HTTPException(429, "인증 요청이 많습니다. 한 시간 후 다시 시도해 주세요.")
    if recent.filter(AccountChallenge.target_hash == target, AccountChallenge.created_at > now - timedelta(seconds=60)).first():
        raise HTTPException(429, "인증번호는 60초 후 다시 요청해 주세요.")
    db.query(AccountChallenge).filter(AccountChallenge.target_hash == target, AccountChallenge.purpose == purpose, AccountChallenge.consumed_at.is_(None)).update({"consumed_at": now}, synchronize_session=False)
    challenge_id, code = secrets.token_hex(16), f"{secrets.randbelow(1000000):06d}"
    db.add(AccountChallenge(id=challenge_id, user_id=user.id if user else None, target_hash=target, request_hash=ip,
        purpose=purpose, code_hash=digest(challenge_id + code), expires_at=now + timedelta(minutes=5)))
    db.query(AccountChallenge).filter(AccountChallenge.created_at < now - timedelta(days=1)).delete(synchronize_session=False)
    db.commit()
    if purpose in ("SIGNUP_EMAIL", "VERIFY_EMAIL", "REGISTER_EMAIL"):
        if not deliver_safely(email, code, challenge_id):
            db.query(AccountChallenge).filter(AccountChallenge.id == challenge_id).update({"consumed_at": datetime.utcnow()}, synchronize_session=False)
            db.commit()
            raise HTTPException(502, "인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.")
    elif user:
        background.add_task(deliver_safely, email, code, challenge_id)
    return {"challenge_id": challenge_id, "message": "인증번호를 발송했습니다. 5분 안에 입력해 주세요." if purpose in ("SIGNUP_EMAIL", "VERIFY_EMAIL", "REGISTER_EMAIL") else "입력한 이메일이 대상 계정이면 인증번호가 발송됩니다. 스팸함도 확인해 주세요."}


def consume_code(db, payload, purpose, owner_id=None, allow_unbound=False):
    challenge = db.query(AccountChallenge).filter(AccountChallenge.id == payload.challenge_id).with_for_update().first()
    if not challenge or challenge.purpose != purpose or challenge.consumed_at or challenge.expires_at < datetime.utcnow() or challenge.attempts >= 5 or (owner_id is not None and challenge.user_id != owner_id):
        raise HTTPException(400, "인증번호가 만료되었거나 유효하지 않습니다. 다시 요청해 주세요.")
    challenge.attempts += 1
    if not hmac.compare_digest(challenge.code_hash, digest(payload.challenge_id + payload.code)) or (not challenge.user_id and not allow_unbound):
        db.commit()
        raise HTTPException(400, "인증번호를 확인해 주세요. 5회 실패하면 다시 요청해야 합니다.")
    challenge.consumed_at = datetime.utcnow()
    if allow_unbound:
        return challenge
    return db.query(User).filter(User.id == challenge.user_id).with_for_update().one()


class ResidenceInput(BaseModel):
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    accuracy: float = Field(ge=0, le=500, allow_inf_nan=False)
    collected_at: float = Field(allow_inf_nan=False)
    location_accepted: Literal[True]
    policy_version: Literal["2026-10-27"]


@router.post("/residence-verification")
def verify_residence(payload: ResidenceInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from app.models import Region
    from app.routers.regions import locate_region
    now = datetime.utcnow()
    import time
    if not -30 <= time.time() - payload.collected_at / 1000 <= 120:
        raise HTTPException(400, "위치 정보가 오래되었습니다. 현재 위치를 다시 확인해 주세요.")
    from app.security_windows import consume_budget
    consume_budget(db, "residence-account", str(user.id), 5, 600)
    consume_budget(db, "residence-replay", f"{user.id}:{payload.collected_at:.3f}", 1, 180)
    # Coordinates remain client assertions, not proof of physical residence.
    # These checks do not change cross-region read or participation permissions.
    try:
        district = locate_region(payload.latitude, payload.longitude)["district"]
    except HTTPException as error:
        message = {400: "현재 용인시 안에서만 거주 지역을 인증할 수 있습니다.",
            503: "현재 위치 인증 서비스 설정을 확인해 주세요. 고객센터에 문의해 주세요.",
            502: "현재 위치를 확인하지 못했습니다. 잠시 후 다시 인증해 주세요."}.get(error.status_code, error.detail)
        raise HTTPException(error.status_code, message) from None
    region = db.query(Region).filter(Region.name == f"경기도 용인시 {district}").first()
    if not region:
        raise HTTPException(503, "지역 기본 설정을 확인해 주세요. 고객센터에 문의해 주세요.")
    user.region_id = user.residence_region_id = region.id
    user.residence_verified_at, user.location_consent_version = now, POLICY_VERSION
    db.commit()
    return {"message": f"{district} 거주 지역 인증을 완료했습니다. {RESIDENCE_VALID_DAYS}일간 유효합니다.", "region_id": region.id, "region_name": region.name, "expires_at": now + timedelta(days=RESIDENCE_VALID_DAYS)}


@router.get("/verification-options")
def verification_options():
    return {"email_enabled": email_ready(), "phone_enabled": identity_ready(), "signup_enabled": signup_identity_ready(),
        "phone_message": "포트원 통합인증으로 본인확인합니다."}


class AdminRegionInput(BaseModel):
    district: Literal["기흥구", "수지구", "처인구"]


@router.put("/admin-region")
def change_admin_region(payload: AdminRegionInput, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    from app.models import Region
    from app.security import create_access_token
    user = db.query(User).filter(User.id == admin.id).populate_existing().with_for_update().one()
    if not user.is_admin:
        raise HTTPException(403, "관리자 권한이 없습니다.")
    region = db.query(Region).filter(Region.name == f"경기도 용인시 {payload.district}").first()
    if not region:
        raise HTTPException(503, "지역 기본 설정을 확인해 주세요.")
    user.region_id = region.id
    # Administrative selection is not proof of residence after role removal.
    user.residence_verified_at = user.residence_region_id = user.location_consent_version = None
    db.commit()
    token = create_access_token({"sub": str(user.id), "email": user.email or "", "region_id": user.region_id, "sv": user.session_version})
    return {"message": f"관리자 활동 지역을 {payload.district}로 변경했습니다.", "region_id": region.id,
            "region_name": region.name, "access_token": token, "token_type": "bearer"}


@router.post("/profile-photo")
def upload_profile_photo(file: UploadFile = File(...), db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from pathlib import Path
    data, extension = read_image(file)
    if extension not in ("jpg", "png"):
        raise HTTPException(400, "프로필 사진은 JPG·PNG 파일만 업로드할 수 있습니다.")
    path = Path("uploads") / f"profile_{secrets.token_hex(16)}.{extension}"
    try:
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(data)
    except OSError:
        path.unlink(missing_ok=True)
        raise HTTPException(500, "사진을 저장하지 못했습니다. 다시 시도해 주세요.") from None
    db.query(User.id).filter(User.id == user.id).with_for_update().one()
    db.refresh(user)
    old = user.profile_image_url
    user.profile_image_url = f"/uploads/{path.name}"
    commit_submission(db, path)
    delete_profile_image(old)
    return {"message": "프로필 사진을 변경했습니다.", "profile_image_url": user.profile_image_url}


@router.delete("/profile-photo")
def remove_profile_photo(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.query(User.id).filter(User.id == user.id).with_for_update().one()
    db.refresh(user)
    old, user.profile_image_url = user.profile_image_url, None
    db.commit()
    delete_profile_image(old)
    return {"message": "프로필 사진을 삭제했습니다."}


@router.patch("/profile")
def update_profile(payload: ProfileInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if "phone_number" in payload.model_fields_set and payload.phone_number != user.phone_number:
        raise HTTPException(400, "전화번호는 휴대폰 본인확인으로만 등록·변경할 수 있습니다.")
    user.country = payload.country
    db.commit()
    return {"message": "계정 정보를 저장했습니다."}


@router.post("/phone-verification")
def phone_verification(request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    config = identity_config()
    require_email_verified(user)
    now = datetime.utcnow()
    db.query(User.id).filter(User.id == user.id).with_for_update().one()
    recent = db.query(AccountChallenge).filter(AccountChallenge.purpose == "PORTONE_PHONE", AccountChallenge.created_at > now - timedelta(hours=1))
    ip = digest(request.client.host if request.client else "unknown")
    if recent.filter(AccountChallenge.user_id == user.id).count() >= 5 or recent.filter(AccountChallenge.request_hash == ip).count() >= 20:
        raise HTTPException(429, "본인확인 요청이 많습니다. 한 시간 후 다시 시도해 주세요.")
    if recent.filter(AccountChallenge.user_id == user.id, AccountChallenge.created_at > now - timedelta(seconds=30)).first():
        raise HTTPException(429, "30초 후 다시 시도해 주세요.")
    verification_id = secrets.token_hex(16)
    db.add(AccountChallenge(id=verification_id, user_id=user.id, purpose="PORTONE_PHONE", target_hash=digest(str(user.id)),
        request_hash=ip, code_hash=digest(identity_fingerprint(user, config)), expires_at=now + timedelta(minutes=10)))
    db.query(AccountChallenge).filter(AccountChallenge.created_at < now - timedelta(days=1)).delete(synchronize_session=False)
    db.commit()
    return {"identityVerificationId": verification_id, "storeId": config["store"], "channelKey": config["channel"],
        "redirectUrl": config["frontend"] + "/account/identity/callback", "test_mode": config["mode"] == "test"}


class IdentityConfirm(BaseModel):
    identity_verification_id: str = Field(pattern=r"^[a-f0-9]{32}$")


@router.post("/phone-verification/confirm")
def confirm_phone(payload: IdentityConfirm, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    from sqlalchemy.exc import IntegrityError
    config = identity_config()
    challenge = db.query(AccountChallenge).filter(AccountChallenge.id == payload.identity_verification_id).with_for_update().first()
    if not challenge or challenge.purpose != "PORTONE_PHONE" or challenge.user_id != user.id or challenge.consumed_at or challenge.expires_at < datetime.utcnow() or challenge.attempts >= 5 or not hmac.compare_digest(challenge.code_hash, digest(identity_fingerprint(user, config))):
        raise HTTPException(400, "본인확인 요청이 만료되었거나 유효하지 않습니다. 다시 시작해 주세요.")
    challenge.attempts += 1
    db.commit()
    phone, reference, is_test = fetch_identity(challenge.id, challenge.created_at, config)
    # Re-lock after the network call so concurrent callbacks cannot consume twice.
    db.refresh(challenge, with_for_update=True)
    if challenge.consumed_at or challenge.expires_at < datetime.utcnow():
        raise HTTPException(400, "이미 처리되었거나 만료된 본인확인입니다.")
    db.refresh(user, with_for_update=True)
    if not hmac.compare_digest(challenge.code_hash, digest(identity_fingerprint(user, config))):
        raise HTTPException(400, "계정 보안 설정이 변경되었습니다. 다시 시작해 주세요.")
    challenge.consumed_at = datetime.utcnow()
    from app.services.withdrawals import ensure_rejoin_allowed
    ensure_rejoin_allowed(db, identity_hash=reference)
    if user.identity_reference_hash and not hmac.compare_digest(user.identity_reference_hash, reference):
        raise HTTPException(409, "기존에 본인확인한 사용자와 다릅니다. 고객센터에 문의해 주세요.")
    if db.query(User.id).filter(User.id != user.id, (User.identity_reference_hash == reference) | ((User.phone_number == phone) & User.phone_verified_at.isnot(None))).first():
        raise HTTPException(409, "이미 다른 계정에서 본인확인한 정보입니다. 고객센터에 문의해 주세요.")
    user.phone_number, user.phone_verified_at, user.identity_reference_hash = phone, datetime.utcnow(), reference
    user.identity_verification_method = "TEST_PHONE" if is_test else "LIVE_CI"
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "이미 사용 중인 본인확인 정보입니다. 고객센터에 문의해 주세요.") from None
    return {"message": "본인인증을 완료했습니다. 계정 관리 페이지에서 확인해 주세요.", "verified": True}


@router.post("/password")
def change_password(payload: PasswordChange, request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    retry = request.app.state.request_limiter.check(("password-user", user.id), 5, 300)
    if retry:
        raise HTTPException(429, "비밀번호 변경 시도가 많습니다. 잠시 후 다시 시도해 주세요.", headers={"Retry-After": str(retry)})
    if not user.password or user.login_provider != "LOCAL":
        raise HTTPException(400, "소셜 로그인 계정의 비밀번호는 해당 제공자에서 관리해 주세요.")
    if len(payload.current_password.encode()) > 72 or not verify_password(payload.current_password, user.password):
        raise HTTPException(400, "현재 비밀번호가 일치하지 않습니다.")
    if verify_password(payload.new_password, user.password):
        raise HTTPException(400, "기존 비밀번호와 다른 비밀번호를 입력해 주세요.")
    user.password = hash_password(payload.new_password)
    user.session_version += 1
    db.commit()
    return {"message": "비밀번호를 변경했습니다. 모든 기기에서 다시 로그인해 주세요."}


@router.post("/email-registration/request")
def request_email_registration(payload: ResetRequest, request: Request, background: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if user.email:
        raise HTTPException(409, "이미 등록된 이메일이 있습니다.")
    if db.query(User.id).filter(func.lower(User.email) == payload.email).first():
        raise HTTPException(409, "등록할 수 없는 이메일입니다. 다른 이메일을 사용해 주세요.")
    return issue_code(db, request, payload.email, "REGISTER_EMAIL", user, background)


@router.post("/email-registration/confirm")
def confirm_email_registration(payload: EmailRegistrationConfirm, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    challenge = consume_code(db, payload, "REGISTER_EMAIL", user.id, allow_unbound=True)
    if not hmac.compare_digest(challenge.target_hash, digest(payload.email)):
        db.commit()  # A correct code cannot be reused for another address.
        raise HTTPException(400, "인증번호를 받은 이메일을 입력해 주세요.")
    user = db.query(User).filter(User.id == user.id).populate_existing().with_for_update().one()
    if user.email or db.query(User.id).filter(func.lower(User.email) == payload.email).first():
        db.rollback()
        raise HTTPException(409, "이미 등록되었거나 사용할 수 없는 이메일입니다.")
    user.email = payload.email
    user.email_verified_at = datetime.utcnow()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "이미 등록된 이메일입니다. 다른 이메일을 사용해 주세요.") from None
    return {"message": "이메일을 등록했습니다. 인증 제출 목록에도 표시됩니다."}


@router.post("/email-verification/request")
def request_email_verification(request: Request, background: BackgroundTasks, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not user.email:
        raise HTTPException(400, "연결된 이메일이 없습니다. 고객센터를 이용해 주세요.")
    return issue_code(db, request, user.email, "VERIFY_EMAIL", user, background)


@router.post("/email-verification/confirm")
def confirm_email(payload: CodeInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    verified_user = consume_code(db, payload, "VERIFY_EMAIL", user.id)
    verified_user.email_verified_at = datetime.utcnow()
    db.commit()
    return {"message": "이메일 인증을 완료했습니다."}


@router.post("/password-reset/request")
def request_reset(payload: ResetRequest, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email, User.login_provider == "LOCAL", User.password.isnot(None)).first()
    return issue_code(db, request, payload.email, "RESET_PASSWORD", user, background)


@router.post("/password-reset/confirm")
def confirm_reset(payload: ResetConfirm, db: Session = Depends(get_db)):
    user = consume_code(db, payload, "RESET_PASSWORD")
    if not user.password or user.login_provider != "LOCAL":
        raise HTTPException(400, "소셜 계정은 해당 제공자에서 계정을 복구해 주세요.")
    if verify_password(payload.new_password, user.password):
        raise HTTPException(400, "기존 비밀번호와 다른 비밀번호를 입력해 주세요.")
    user.password = hash_password(payload.new_password)
    user.email_verified_at = datetime.utcnow()
    user.session_version += 1
    db.commit()
    return {"message": "비밀번호를 재설정했습니다. 새 비밀번호로 로그인해 주세요."}


@router.get("/user-preferences")
def preferences(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.query(UserPreference, User.nickname).join(User, User.id == UserPreference.target_id).filter(UserPreference.owner_id == user.id).all()
    return [{"user_id": row.target_id, "nickname": nickname or "동네 이웃", "blocked": row.blocked, "hidden": row.hidden} for row, nickname in rows]


@router.get("/user-search")
def search_users(q: str = "", db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if not 2 <= len(q.strip()) <= 30:
        return []
    rows = db.query(User).filter(User.id != user.id, User.nickname.contains(q.strip(), autoescape=True)).order_by(User.nickname, User.id).limit(20).all()
    return [{"user_id": row.id, "nickname": row.nickname} for row in rows]


@router.put("/user-preferences/{target_id}")
def set_preference(target_id: int, payload: PreferenceInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if target_id == user.id or not db.query(User.id).filter(User.id == target_id).first():
        raise HTTPException(400, "설정할 수 없는 사용자입니다.")
    # The owner lock serializes simultaneous changes to the same preference list.
    db.query(User.id).filter(User.id == user.id).with_for_update().one()
    row = db.get(UserPreference, (user.id, target_id))
    if not payload.blocked and not payload.hidden:
        if row:
            db.delete(row)
    else:
        if not row:
            row = UserPreference(owner_id=user.id, target_id=target_id)
            db.add(row)
        row.blocked, row.hidden = payload.blocked, payload.hidden
    db.commit()
    return {"message": "사용자 설정을 저장했습니다."}
