"""The caller locks the actor row; record and money changes commit together."""
import hashlib
import json
from fastapi import HTTPException
from app.models import IdempotencyRecord


def fingerprint(operation, resource_id, payload=None):
    data=json.dumps([operation, resource_id, payload], sort_keys=True, separators=(',',':'))
    return hashlib.sha256(data.encode()).hexdigest()


def replay(db, user_id, key, request_hash):
    if key is None:  # Internal callers; HTTP endpoints always require the header.
        return None
    record=db.get(IdempotencyRecord, (user_id, key))
    if not record:
        return None
    if record.request_hash != request_hash:
        raise HTTPException(409, '같은 Idempotency-Key를 다른 요청에 사용할 수 없습니다.')
    return json.loads(record.response_json)


def remember(db, user_id, key, request_hash, response):
    if key is not None:
        db.add(IdempotencyRecord(user_id=user_id,key=key,request_hash=request_hash,
                                 response_json=json.dumps(response,ensure_ascii=False)))
