"""Withdrawal contracts; source added without executing tests."""
from datetime import datetime, timedelta
from io import BytesIO
from zipfile import ZipFile
from xml.etree import ElementTree as ET

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app import models as m
from app.routers import users, auth
from app.security import create_access_token
from app.services import withdrawals as w


@pytest.fixture
def withdrawal_env(tmp_path, monkeypatch):
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    monkeypatch.setattr(w, "REPORT", tmp_path / "private" / "withdrawals.xlsx")
    with Session(engine) as db:
        db.add(m.Region(id=1, name="경기도 용인시 기흥구")); db.flush()
        member = m.User(email="leaving@example.invalid", nickname="탈퇴이웃", region_id=1,
                        login_provider="KAKAO", social_id="withdrawal-test-social")
        admin = m.User(email="admin@example.invalid", nickname="운영자", region_id=1, is_admin=True)
        db.add_all([member, admin]); db.commit()
        app = FastAPI(); app.include_router(users.router)
        app.dependency_overrides[get_db] = lambda: db
        with TestClient(app) as client:
            yield db, member, admin, client
    engine.dispose()


def headers(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id)})}


PAYLOAD = {"reason": "OTHER", "detail": "=개선해주세요", "acknowledged": True, "confirmation": "탈퇴"}


def test_withdrawal_requires_reason_confirmation_and_other_detail(withdrawal_env):
    db, member, _, client = withdrawal_env
    assert client.get("/users/admin/withdrawals/export", headers=headers(member)).status_code == 403
    for payload in ({}, {**PAYLOAD, "detail": " "}, {**PAYLOAD, "acknowledged": False}, {**PAYLOAD, "confirmation": "확인"}):
        assert client.request("DELETE", "/users/me", headers=headers(member), json=payload).status_code == 422
    assert db.get(m.User, member.id) is not None
    assert db.query(m.Withdrawal).count() == 0


def test_withdrawal_writes_private_excel_and_blocks_email_and_social_signup(withdrawal_env):
    db, member, admin, client = withdrawal_env
    member_id, token = member.id, headers(member)
    assert client.request("DELETE", "/users/me", headers=token, json=PAYLOAD).status_code == 200
    assert db.get(m.User, member_id) is None
    assert db.query(m.Withdrawal).one().detail == PAYLOAD["detail"]
    for identity in ({"email": "LEAVING@example.invalid"}, {"provider": "KAKAO", "social_id": "withdrawal-test-social"}):
        with pytest.raises(HTTPException) as error:
            w.ensure_rejoin_allowed(db, **identity)
        assert error.value.status_code == 403
    with pytest.raises(HTTPException):
        auth.save_signup(db, m.User(email="leaving@example.invalid", nickname="재가입", region_id=1))
    assert client.get("/users/admin/withdrawals/export").status_code in (401, 403)
    response = client.get("/users/admin/withdrawals/export", headers=headers(admin))
    assert response.status_code == 200
    with ZipFile(BytesIO(response.content)) as book:
        sheet = ET.fromstring(book.read("xl/worksheets/sheet1.xml"))
        text = "".join(sheet.itertext())
        assert "leaving@example.invalid" not in text
        assert PAYLOAD["detail"] in text
        assert not sheet.findall(".//{*}f")


def test_expired_record_allows_rejoin_and_removes_identifier_hashes(withdrawal_env):
    db, member, _, _ = withdrawal_env
    record = w.record_withdrawal(db, member, "NOT_USING")
    record.rejoin_available_at = datetime.utcnow() - timedelta(seconds=1)
    db.commit()
    w.ensure_rejoin_allowed(db, email=member.email)
    w.refresh_report(db); db.refresh(record)
    assert record.email_hash is None and record.social_hash is None and record.identity_hash is None
    assert record.account_label == "보관기간 만료"


def test_failed_excel_write_does_not_lose_withdrawal_ledger(withdrawal_env, tmp_path, monkeypatch):
    db, member, _, client = withdrawal_env
    blocker = tmp_path / "not-a-directory"; blocker.write_text("occupied")
    monkeypatch.setattr(w, "REPORT", blocker / "withdrawals.xlsx")
    member_id = member.id
    response = client.request("DELETE", "/users/me", headers=headers(member), json=PAYLOAD)
    assert response.status_code == 200
    assert db.get(m.User, member_id) is None
    assert db.query(m.Withdrawal).filter_by(user_id=member_id).count() == 1
