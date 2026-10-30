"""PortOne V2 server verification. Never trust browser identity attributes."""
import hashlib
import hmac
import os
import re
from datetime import datetime, timezone, timedelta
from urllib.parse import urlsplit

import requests
from fastapi import HTTPException


def identity_ready():
    return all(os.getenv(key, "").strip() for key in ("PORTONE_API_SECRET", "PORTONE_STORE_ID", "PORTONE_IDENTITY_CHANNEL_KEY", "IDENTITY_HASH_KEY")) and len(os.getenv("IDENTITY_HASH_KEY", "")) >= 32


def identity_config():
    if not identity_ready():
        raise HTTPException(503, "본인확인 서비스 설정 전입니다. 관리자에게 문의해 주세요.")
    frontend = os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
    parsed = urlsplit(frontend)
    mode = os.getenv("PORTONE_IDENTITY_MODE", "test")
    if mode not in ("test", "live") or parsed.scheme not in ("https", "http") or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment or (parsed.scheme != "https" and parsed.hostname not in ("localhost", "127.0.0.1")):
        raise HTTPException(503, "본인확인 모드와 FRONTEND_URL 설정을 확인해 주세요. 운영 환경은 HTTPS가 필요합니다.")
    return {"store": os.environ["PORTONE_STORE_ID"].strip(), "channel": os.environ["PORTONE_IDENTITY_CHANNEL_KEY"].strip(), "mode": mode, "frontend": frontend}


def signup_identity_ready():
    try:
        return identity_config()["mode"] == "live"
    except HTTPException:
        return False


def identity_fingerprint(user, config):
    return f"portone:{user.id}:{user.session_version}:{config['store']}:{config['channel']}:{config['mode']}"


def fetch_identity(verification_id, created_at, config):
    try:
        response = requests.get(f"https://api.portone.io/identity-verifications/{verification_id}",
            params={"storeId": config["store"]}, headers={"Authorization": "PortOne " + os.environ["PORTONE_API_SECRET"]}, timeout=(3, 5))
        response.raise_for_status()
        result = response.json()
    except (requests.RequestException, ValueError):
        raise HTTPException(502, "본인확인 결과를 조회하지 못했습니다. 잠시 후 다시 확인해 주세요.") from None
    if not isinstance(result, dict):
        raise HTTPException(502, "본인확인 응답 형식이 올바르지 않습니다.")
    channel, customer = result.get("channel") or {}, result.get("verifiedCustomer") or {}
    if not isinstance(channel, dict) or not isinstance(customer, dict) or result.get("id") != verification_id or result.get("status") != "VERIFIED" or channel.get("key") != config["channel"] or channel.get("pgProvider") != "INICIS_UNIFIED" or channel.get("type") not in ("TEST", "LIVE"):
        raise HTTPException(400, "본인확인이 완료되지 않았거나 인증 채널이 일치하지 않습니다.")
    try:
        verified_at = datetime.fromisoformat(result["verifiedAt"].replace("Z", "+00:00"))
        if verified_at.tzinfo is None:
            raise ValueError()
        verified_at = verified_at.astimezone(timezone.utc).replace(tzinfo=None)
        if not created_at - timedelta(seconds=30) <= verified_at <= datetime.utcnow() + timedelta(seconds=30):
            raise ValueError()
    except (KeyError, ValueError, TypeError, AttributeError):
        raise HTTPException(400, "본인확인 시각이 유효하지 않습니다. 다시 시작해 주세요.") from None
    if config["mode"] == "test":
        return None, None, True
    if channel["type"] != "LIVE" or "test" in str(channel.get("pgMerchantId", "")).lower():
        raise HTTPException(400, "테스트 채널은 실제 본인확인에 사용할 수 없습니다.")
    phone, ci = customer.get("phoneNumber"), customer.get("ci")
    if not isinstance(phone, str) or not re.fullmatch(r"010\d{8}", phone) or not isinstance(ci, str) or not ci.strip() or len(ci) > 512:
        raise HTTPException(400, "인증기관이 전화번호 또는 CI를 제공하지 않았습니다. 다른 인증수단을 선택하거나 고객센터에 문의해 주세요.")
    reference = hmac.new(os.environ["IDENTITY_HASH_KEY"].encode(), ("portone:ci:" + ci).encode(), hashlib.sha256).hexdigest()
    return phone, reference, False
