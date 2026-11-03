"""Minimal withdrawal ledger, rejoin cooldown and private Excel snapshot."""
import logging
import os
import re
from datetime import datetime, timedelta
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from xml.etree.ElementTree import Element, SubElement, tostring
from zipfile import ZipFile, ZIP_DEFLATED

from fastapi import HTTPException
from pydantic import BaseModel, Field, model_validator
from typing import Literal
from sqlalchemy import or_, text

from app.account_flows import digest
from app.models import Withdrawal

REASONS = {"NOT_USING": "이용 빈도가 줄었어요", "CONTENT": "원하는 콘텐츠가 부족해요", "INCONVENIENT": "서비스 이용이 불편해요", "PRIVACY": "개인정보가 걱정돼요", "OTHER": "기타"}
REPORT = Path(__file__).resolve().parents[2] / "private" / "withdrawals.xlsx"
report_lock = Lock()


class WithdrawalInput(BaseModel):
    reason: Literal["NOT_USING", "CONTENT", "INCONVENIENT", "PRIVACY", "OTHER"]
    detail: str = Field(default="", max_length=500)
    acknowledged: Literal[True]
    confirmation: Literal["탈퇴"]

    @model_validator(mode="after")
    def other_reason(self):
        self.detail = self.detail.strip()
        if self.reason == "OTHER" and not self.detail:
            raise ValueError("기타 사유를 입력해주세요.")
        return self


def identity_keys(email=None, provider=None, social_id=None, identity_hash=None):
    return {"email_hash": digest("withdraw:email:" + email.strip().lower()) if email else None,
            "social_hash": digest("withdraw:social:" + provider + ":" + social_id) if provider and social_id else None,
            "identity_hash": identity_hash}


def lock_keys(db, keys):
    if db.bind.dialect.name == "postgresql":
        for value in sorted(value for value in keys.values() if value):
            db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": int(value[:15], 16)})


def ensure_rejoin_allowed(db, **identity):
    keys = identity_keys(**identity)
    lock_keys(db, keys)
    checks = [getattr(Withdrawal, key) == value for key, value in keys.items() if value]
    if checks and db.query(Withdrawal.id).filter(or_(*checks), Withdrawal.rejoin_available_at > datetime.utcnow()).first():
        raise HTTPException(403, "회원 탈퇴 후 30일 동안은 새 계정을 만들 수 없습니다.")


def record_withdrawal(db, user, reason="OTHER", detail=""):
    keys = identity_keys(user.email, user.login_provider, user.social_id, user.identity_reference_hash)
    lock_keys(db, keys)
    label = user.login_provider + " 계정"
    if user.email:
        local, _, domain = user.email.partition("@")
        label = local[:1] + "***@" + domain
    now = datetime.utcnow()
    row = Withdrawal(user_id=user.id, account_label=label, login_provider=user.login_provider,
        reason=reason, detail=detail, withdrawn_at=now,
        rejoin_available_at=now + timedelta(days=30), **keys)
    db.add(row)
    return row


def anonymize_expired(db):
    db.query(Withdrawal).filter(Withdrawal.rejoin_available_at <= datetime.utcnow()).update(
        {"email_hash": None, "social_hash": None, "identity_hash": None, "account_label": "보관기간 만료"}, synchronize_session=False)


def workbook_bytes(rows, sheet_name="회원 탈퇴 기록"):
    """Inline strings prevent spreadsheet formulas; no external Excel package."""
    sheet = Element("worksheet", xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main")
    data = SubElement(sheet, "sheetData")
    for number, values in enumerate(rows, 1):
        row = SubElement(data, "row", r=str(number))
        for index, value in enumerate(values):
            if isinstance(value, (int, float)) and not isinstance(value, bool):
                cell = SubElement(row, "c", r=chr(65 + index) + str(number), t="n")
                SubElement(cell, "v").text = str(value)
                continue
            cell = SubElement(row, "c", r=chr(65 + index) + str(number), t="inlineStr")
            cleaned = re.sub(r"[^\x09\x0a\x0d\x20-\ud7ff\ue000-\ufffd\U00010000-\U0010ffff]", "", str(value))
            SubElement(SubElement(cell, "is"), "t").text = cleaned[:32767]
    output = BytesIO()
    with ZipFile(output, "w", ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
        archive.writestr("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
        from xml.sax.saxutils import quoteattr
        archive.writestr("xl/workbook.xml", '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name=' + quoteattr(sheet_name) + ' sheetId="1" r:id="rId1"/></sheets></workbook>')
        archive.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
        archive.writestr("xl/worksheets/sheet1.xml", tostring(sheet, encoding="utf-8", xml_declaration=True))
    return output.getvalue()


def refresh_report(db):
    with report_lock:
        if db.bind.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(81227001)"))
        anonymize_expired(db)
        rows = [["기록 번호", "탈퇴 회원 번호", "계정(마스킹)", "로그인 방식", "탈퇴 사유", "상세 사유", "탈퇴일(UTC)", "재가입 가능일(UTC)"]]
        rows += [[row.id, row.user_id, row.account_label, row.login_provider, REASONS.get(row.reason, row.reason), row.detail,
                  row.withdrawn_at.isoformat(timespec="seconds"), row.rejoin_available_at.isoformat(timespec="seconds")]
                 for row in db.query(Withdrawal).order_by(Withdrawal.id).all()]
        REPORT.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = None
        try:
            with NamedTemporaryFile(dir=REPORT.parent, suffix=".xlsx", delete=False) as output:
                temporary = Path(output.name)
                output.write(workbook_bytes(rows))
            os.chmod(temporary, 0o600)
            os.replace(temporary, REPORT)
            db.commit()
        finally:
            if temporary:
                temporary.unlink(missing_ok=True)
    return REPORT


def scheduled_refresh_report():
    from app.database import SessionLocal
    with SessionLocal() as db:
        try:
            refresh_report(db)
        except Exception:
            db.rollback()
            logging.getLogger(__name__).error("withdrawal_report_refresh_failed")
