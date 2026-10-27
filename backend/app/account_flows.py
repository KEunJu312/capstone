"""Bounded, expiring, single-use grants shared by signup, OAuth and recovery."""
import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field
from app.models import AccountChallenge

POLICY_VERSION = "2026-10-27"


class ConsentInput(BaseModel):
    terms_accepted: Literal[True]
    privacy_accepted: Literal[True]
    policy_version: Literal["2026-10-27"]


class TicketInput(BaseModel):
    ticket: str = Field(pattern=r"^[a-f0-9]{32}\.[a-f0-9]{64}$")


def digest(value):
    key = os.getenv("SECRET_KEY")
    if not key:
        raise HTTPException(503, "인증 보안 설정을 확인해 주세요.")
    return hmac.new(key.encode(), value.encode(), hashlib.sha256).hexdigest()


def issue_flow(db, request, purpose, target, user_id=None, context=None):
    now = datetime.utcnow()
    target_hash, ip = digest(target), digest(request.client.host if request.client else "unknown")
    if db.bind.dialect.name == "postgresql":
        from sqlalchemy import text
        db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": int(ip[:15], 16)})
    recent = db.query(AccountChallenge).filter(AccountChallenge.created_at > now - timedelta(hours=1))
    if recent.filter(AccountChallenge.request_hash == ip).count() >= 30 or recent.filter(AccountChallenge.target_hash == target_hash).count() >= 10:
        raise HTTPException(429, "인증 요청이 많습니다. 한 시간 후 다시 시도해 주세요.")
    nonce, flow_id = secrets.token_hex(32), secrets.token_hex(16)
    flow = AccountChallenge(id=flow_id, user_id=user_id, purpose=purpose, target_hash=target_hash,
        request_hash=ip, code_hash=digest(flow_id + nonce), context=context, expires_at=now + timedelta(minutes=10))
    db.query(AccountChallenge).filter(AccountChallenge.created_at < now - timedelta(days=1)).delete(synchronize_session=False)
    db.add(flow); db.commit()
    return flow, flow_id + "." + nonce


def read_flow(db, ticket, purpose):
    import re
    if not re.fullmatch(r"[a-f0-9]{32}\.[a-f0-9]{64}", ticket):
        raise HTTPException(400, "인증 요청을 확인할 수 없습니다. 다시 시작해 주세요.")
    flow_id, nonce = ticket.split(".")
    flow = db.query(AccountChallenge).filter(AccountChallenge.id == flow_id).with_for_update().first()
    if not flow or flow.purpose != purpose or flow.consumed_at or flow.expires_at < datetime.utcnow() or not hmac.compare_digest(flow.code_hash, digest(flow_id + nonce)):
        raise HTTPException(400, "인증 요청이 만료되었거나 이미 사용되었습니다. 다시 시작해 주세요.")
    return flow
