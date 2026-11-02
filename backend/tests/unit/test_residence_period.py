from datetime import datetime, timedelta
from types import SimpleNamespace
import pytest
from app import security


@pytest.mark.parametrize('age,valid', [(30, True), (89.999, True), (90, False), (91, False), (-1, False)])
def test_residence_expires_exactly_at_ninety_days(monkeypatch, age, valid):
    now = datetime(2026, 11, 2, 0, 0, 0)
    class Clock(datetime):
        @classmethod
        def utcnow(cls): return now
    monkeypatch.setattr(security, 'datetime', Clock)
    user = SimpleNamespace(residence_verified_at=now-timedelta(days=age), residence_region_id=1, region_id=1)
    assert security.residence_valid(user) is valid
    user.region_id = 2
    assert not security.residence_valid(user)
