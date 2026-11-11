"""Database-backed request budgets shared across workers; never store raw identities."""
import os
from datetime import datetime, timedelta
from fastapi import HTTPException
from sqlalchemy import select, text
from app.account_flows import digest
from app.models import SecurityWindow


def consume_budget(db, namespace, identity, limit, seconds):
    # Call before making domain changes: the budget is committed even on failure.
    key = digest(namespace + ":" + identity)
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": int(key[:15], 16)})
    elif os.getenv("APP_ENV") == "production":
        raise HTTPException(503, "보안 요청 제한 저장소를 확인해 주세요.")
    now = datetime.utcnow()
    row = db.get(SecurityWindow, key, with_for_update=True)
    if row is None:
        row = SecurityWindow(key=key, count=0, expires_at=now + timedelta(seconds=seconds))
        db.add(row)
    elif row.expires_at <= now:
        row.count, row.expires_at = 0, now + timedelta(seconds=seconds)
    if row.count >= limit:
        retry = max(1, int((row.expires_at - now).total_seconds()) + 1)
        db.rollback()
        raise HTTPException(429, "요청이 많거나 이미 처리한 요청입니다. 잠시 후 다시 시도해 주세요.", headers={"Retry-After": str(retry)})
    row.count += 1
    # Persist a renewed expiry before cleanup; production sessions disable autoflush.
    db.flush()
    expired = select(SecurityWindow.key).where(SecurityWindow.expires_at < now - timedelta(days=1)).with_for_update(skip_locked=True)
    db.query(SecurityWindow).filter(SecurityWindow.key.in_(expired)).delete(synchronize_session=False)
    db.commit()
