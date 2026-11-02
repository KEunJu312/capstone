"""Verify one person before creating either a local or social account."""
import re
import secrets
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import Field, model_validator
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.account_flows import ConsentInput, TicketInput, digest, issue_flow, read_flow
from app.database import get_db
from app.identity import identity_config, fetch_identity
from app.models import User
from app.services.oauth import BROWSER_COOKIE, read_grant
from app.services.withdrawals import ensure_rejoin_allowed

router = APIRouter(prefix="/signup/identity")
TICKET = r"^[a-f0-9]{32}\.[a-f0-9]{64}$"


class SignupIdentityRequest(ConsentInput):
    email_ticket: str | None = Field(default=None, pattern=TICKET)
    social_ticket: str | None = Field(default=None, min_length=20, max_length=128)

    @model_validator(mode="after")
    def one_credential(self):
        if bool(self.email_ticket) == bool(self.social_ticket):
            raise ValueError("가입 인증 정보 하나가 필요합니다.")
        return self


def available_identity(db, phone, reference):
    ensure_rejoin_allowed(db, identity_hash=reference)
    if db.query(User.id).filter(or_(User.identity_reference_hash == reference,
            (User.phone_number == phone) & User.phone_verified_at.isnot(None))).first():
        raise HTTPException(409, "이미 가입된 계정이 있습니다. 기존 계정으로 로그인하거나 계정 찾기를 이용해 주세요.")


@router.post("/request")
def request_identity(payload: SignupIdentityRequest, request: Request, db: Session = Depends(get_db)):
    config = identity_config()
    credential = payload.email_ticket or payload.social_ticket
    if payload.email_ticket:
        read_flow(db, credential, "SIGNUP_READY")
    else:
        read_grant(db, credential, "signup", request.cookies.get(BROWSER_COOKIE))
    flow, ticket = issue_flow(db, request, "SIGNUP_PHONE", credential, context={
        "credential_hash": digest(credential), "store": config["store"],
        "channel": config["channel"], "mode": config["mode"]})
    return {"identityVerificationId": flow.id, "storeId": config["store"], "channelKey": config["channel"],
        "redirectUrl": config["frontend"] + "/account/identity/callback", "test_mode": config["mode"] == "test", "ticket": ticket}


@router.post("/confirm")
def confirm_identity(payload: TicketInput, request: Request, db: Session = Depends(get_db)):
    config = identity_config()
    flow = read_flow(db, payload.ticket, "SIGNUP_PHONE")
    if flow.attempts >= 5 or any(flow.context.get(k) != config[k] for k in ("store", "channel", "mode")):
        raise HTTPException(400, "가입 본인확인 요청이 유효하지 않습니다. 다시 시작해 주세요.")
    flow.attempts += 1
    db.commit()
    phone, reference, is_test = fetch_identity(flow.id, flow.created_at, config)
    if is_test != (config["mode"] == "test") or not phone or not reference:
        raise HTTPException(400, "본인확인 결과가 유효하지 않습니다. 다시 인증해 주세요.")
    flow = read_flow(db, payload.ticket, "SIGNUP_PHONE")
    available_identity(db, phone, reference)
    flow.consumed_at = datetime.utcnow()
    _, ticket = issue_flow(db, request, "SIGNUP_IDENTITY_READY", reference, context={
        "credential_hash": flow.context["credential_hash"], "phone": phone, "reference": reference,
        "method": "TEST_PHONE" if is_test else "LIVE_CI"})
    return {"message": "본인확인을 완료했습니다. 10분 안에 가입을 완료해 주세요.", "verified": True, "signup_identity_ticket": ticket}


def verified_signup_identity(db, ticket, credential):
    if not ticket:
        raise HTTPException(403, "가입 전 휴대폰 본인확인을 완료해 주세요.")
    flow = read_flow(db, ticket, "SIGNUP_IDENTITY_READY")
    context = flow.context or {}
    if not secrets.compare_digest(context.get("credential_hash", ""), digest(credential)):
        raise HTTPException(400, "본인확인한 가입 요청과 일치하지 않습니다. 다시 인증해 주세요.")
    phone, reference = context.get("phone", ""), context.get("reference", "")
    if not re.fullmatch(r"010\d{8}", phone) or not re.fullmatch(r"[a-f0-9]{64}", reference):
        raise HTTPException(400, "본인확인 결과가 유효하지 않습니다.")
    available_identity(db, phone, reference)
    flow.consumed_at = datetime.utcnow()
    flow.context = None
    return {"phone_number": phone, "phone_verified_at": datetime.utcnow(), "identity_reference_hash": reference,
            "identity_verification_method": context.get("method", "LIVE_CI")}
