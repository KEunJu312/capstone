"""Account lookup and phone recovery require ownership proof before disclosure."""
from datetime import datetime, timedelta
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.database import get_db
from app.models import User
from app.account_flows import TicketInput, issue_flow, read_flow
from app.identity import identity_config, fetch_identity
from app.security import hash_password, verify_password
from app.routers.account import ResetRequest, CodeInput, PasswordInput, consume_code, issue_code

router = APIRouter(prefix="/account/recovery", tags=["Account recovery"])


def account_label(user):
    email = user.email
    if email:
        local, domain = email.split("@", 1)
        email = local[:min(2, max(1, len(local) - 1))] + "***@" + domain
    return {"email": email, "provider": user.login_provider}


@router.post("/email/request")
def find_email(payload: ResetRequest, request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    user = db.query(User).filter(func.lower(User.email) == payload.email, User.email_verified_at.isnot(None)).first()
    return issue_code(db, request, payload.email, "FIND_EMAIL", user, background)


@router.post("/email/confirm")
def confirm_email(payload: CodeInput, db: Session = Depends(get_db)):
    user = consume_code(db, payload, "FIND_EMAIL")
    result = account_label(user)
    db.commit()
    return {"message": "인증한 이메일에 연결된 가입 정보를 확인했습니다.", "account": result}


class PhoneRequest(BaseModel):
    purpose: Literal["FIND_ID", "RESET_PASSWORD"]


@router.post("/phone/request")
def request_phone(payload: PhoneRequest, request: Request, db: Session = Depends(get_db)):
    config = identity_config()
    flow, ticket = issue_flow(db, request, "RECOVERY_PHONE", request.client.host if request.client else "unknown",
        context={"purpose": payload.purpose, "store": config["store"], "channel": config["channel"], "mode": config["mode"]})
    return {"identityVerificationId": flow.id, "storeId": config["store"], "channelKey": config["channel"],
        "redirectUrl": config["frontend"] + "/account/identity/callback", "test_mode": config["mode"] == "test", "ticket": ticket}


@router.post("/phone/confirm")
def confirm_phone(payload: TicketInput, request: Request, db: Session = Depends(get_db)):
    config = identity_config()
    flow = read_flow(db, payload.ticket, "RECOVERY_PHONE")
    if flow.attempts >= 5 or any(flow.context.get(key) != config[key] for key in ("store", "channel", "mode")):
        raise HTTPException(400, "인증 요청이 만료되었습니다. 다시 시작해 주세요.")
    flow.attempts += 1; db.commit()
    _, reference, is_test = fetch_identity(flow.id, flow.created_at, config)
    flow = read_flow(db, payload.ticket, "RECOVERY_PHONE")
    flow.consumed_at = datetime.utcnow()
    if is_test:
        db.commit()
        return {"message": "테스트 인증을 완료했습니다. 실제 계정 조회나 비밀번호 재설정은 진행하지 않습니다.", "verified": False}
    user = db.query(User).filter(User.identity_reference_hash == reference, User.phone_verified_at.isnot(None)).first()
    if not user:
        db.commit()
        raise HTTPException(400, "본인확인 정보가 연결된 계정을 찾을 수 없습니다. 가입한 이메일을 이용해 주세요.")
    if flow.context["purpose"] == "FIND_ID":
        result = account_label(user); db.commit()
        return {"message": "본인확인 정보에 연결된 가입 정보를 확인했습니다.", "verified": True, "account": result}
    if user.login_provider != "LOCAL" or not user.password:
        db.commit()
        return {"message": "소셜 로그인 계정입니다. 해당 제공자에서 비밀번호를 복구해 주세요.", "verified": True, "account": account_label(user)}
    reset, ticket = issue_flow(db, request, "RESET_PHONE_READY", str(user.id), user.id, {"session_version": user.session_version})
    reset.expires_at = datetime.utcnow() + timedelta(minutes=5); db.commit()
    return {"message": "본인확인을 완료했습니다. 5분 안에 새 비밀번호를 설정해 주세요.", "verified": True, "reset_ticket": ticket}


class PhoneReset(PasswordInput, TicketInput):
    pass


@router.post("/phone/reset")
def reset_phone(payload: PhoneReset, db: Session = Depends(get_db)):
    flow = read_flow(db, payload.ticket, "RESET_PHONE_READY")
    user = db.query(User).filter(User.id == flow.user_id).with_for_update().first()
    if not user or user.login_provider != "LOCAL" or not user.password or user.session_version != flow.context["session_version"]:
        raise HTTPException(400, "재설정 요청이 유효하지 않습니다. 다시 시작해 주세요.")
    if verify_password(payload.new_password, user.password):
        raise HTTPException(400, "기존 비밀번호와 다른 비밀번호를 입력해 주세요.")
    user.password = hash_password(payload.new_password)
    user.session_version += 1
    flow.consumed_at = datetime.utcnow(); db.commit()
    return {"message": "비밀번호를 변경했습니다. 모든 기기에서 다시 로그인해 주세요."}
