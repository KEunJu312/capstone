"""Synthetic provider responses only; no network or personal data."""
import json
from datetime import datetime, timedelta, timezone
from unittest.mock import Mock

import pytest
from fastapi import HTTPException

from app.identity import fetch_identity


@pytest.fixture
def provider(monkeypatch):
    result = {
        "id": "synthetic-request", "status": "VERIFIED",
        "verifiedAt": datetime.now(timezone.utc).isoformat(),
        "channel": {"key": "synthetic-channel", "type": "TEST", "pgProvider": "INICIS_UNIFIED"},
        "verifiedCustomer": {"name": "SYNTHETIC-NAME", "phoneNumber": "01000000000", "ci": "SYNTHETIC-CI"},
    }
    monkeypatch.setenv("PORTONE_API_SECRET", "synthetic-secret")
    monkeypatch.setenv("IDENTITY_HASH_KEY", "synthetic-hmac-key-at-least-32-characters")
    monkeypatch.setenv("IDENTITY_DIAGNOSTICS_UNTIL", (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat())
    monkeypatch.setattr("app.identity.requests.get", lambda *a, **k: Mock(json=lambda: result))
    return result


def run():
    return fetch_identity("synthetic-request", datetime.utcnow() - timedelta(minutes=1),
                          {"store": "synthetic-store", "channel": "synthetic-channel", "mode": "test"})


def test_diagnostic_records_flags_not_identity_values(provider, caplog):
    with caplog.at_level("INFO", logger="uvicorn.error"):
        phone, reference, is_test = run()
        assert phone == "01000000000" and len(reference) == 64 and is_test
    record = json.loads(caplog.records[-1].message)
    assert record["ci_present"] and record["phone_format_accepted"]
    assert not record["live_channel_accepted"]
    assert not record["di_present"]
    for secret in ("SYNTHETIC-NAME", "01000000000", "SYNTHETIC-CI", "synthetic-secret", "synthetic-request"):
        assert secret not in caplog.text


@pytest.mark.parametrize("deadline", ["", "invalid", "2020-01-01T00:00:00+00:00", "2099-01-01T00:00:00"])
def test_disabled_expired_or_invalid_deadline_is_silent(provider, monkeypatch, caplog, deadline):
    monkeypatch.setenv("IDENTITY_DIAGNOSTICS_UNTIL", deadline)
    with caplog.at_level("INFO", logger="uvicorn.error"):
        assert run()[2] is True
    assert not caplog.records


def test_missing_or_malformed_fields_report_false(provider, caplog):
    provider["verifiedCustomer"] = {"phoneNumber": "invalid", "ci": 123}
    with caplog.at_level("INFO", logger="uvicorn.error"), pytest.raises(HTTPException):
        run()
    record = json.loads(caplog.records[-1].message)
    assert not record["phone_format_accepted"] and not record["ci_format_accepted"]
    assert not record["ci_present"] and not record["name_present"]


def test_untrusted_channel_does_not_emit_success_diagnostic(provider, caplog):
    provider["channel"]["key"] = "wrong-channel"
    with caplog.at_level("INFO", logger="uvicorn.error"), pytest.raises(HTTPException):
        run()
    assert not caplog.records
