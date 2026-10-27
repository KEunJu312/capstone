"""OAuth state, signup proof and login codes are bound to one browser and used once."""
import hashlib
import json
import secrets
from datetime import datetime, timedelta
from fastapi import HTTPException
from app.models import AuthGrant

BROWSER_COOKIE = 'oauth_browser'
SIGNUP_COOKIE = 'oauth_signup'


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def issue_grant(db, purpose, browser, payload, seconds=300):
    token = secrets.token_urlsafe(32)
    db.query(AuthGrant).filter(AuthGrant.expires_at < datetime.utcnow()).delete(synchronize_session=False)
    db.add(AuthGrant(token_hash=digest(token), purpose=purpose,
        browser_hash=digest(browser), payload=json.dumps(payload),
        expires_at=datetime.utcnow()+timedelta(seconds=seconds)))
    return token


def read_grant(db, token, purpose, browser, expected=None):
    if not token or not browser:
        raise HTTPException(401, '소셜 인증을 다시 진행해 주세요.')
    grant = db.query(AuthGrant).filter_by(token_hash=digest(token)).with_for_update().first()
    if (not grant or grant.purpose != purpose or grant.expires_at <= datetime.utcnow()
            or not secrets.compare_digest(grant.browser_hash, digest(browser))):
        raise HTTPException(401, '소셜 인증이 만료되었거나 유효하지 않습니다.')
    payload = json.loads(grant.payload)
    if expected and any(payload.get(key) != value for key,value in expected.items()):
        raise HTTPException(401, "소셜 인증 정보가 일치하지 않습니다.")
    return grant, payload


def consume_grant(db, token, purpose, browser, expected=None):
    grant, payload = read_grant(db, token, purpose, browser, expected)
    db.delete(grant)
    db.flush()
    return payload
