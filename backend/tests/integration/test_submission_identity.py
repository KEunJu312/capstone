from datetime import datetime
import pytest
from app import models
from app.security import create_access_token


def headers(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id)})}


@pytest.mark.parametrize("provider,has_email", [("LOCAL", True), ("KAKAO", True), ("NAVER", True), ("KAKAO", False), ("NAVER", False)])
def test_submission_lists_keep_nickname_and_email_separate(client, db_session, user_factory, provider, has_email):
    user = user_factory(email="submitter@example.test" if has_email else None, nickname="제출한 주민")
    user.login_provider = provider
    if provider != "LOCAL" and has_email:
        user.social_email = "provider@example.test"
    admin = user_factory(email="reviewer@example.test", is_admin=True)
    mission = models.DailyMission(title="테스트", description="테스트", mission_date="2026-11-13")
    activity = models.Volunteer(title="테스트", content="테스트", location="용인시", capacity=2,
        start_date=datetime.utcnow(), end_date=datetime.utcnow(), user_id=user.id, region_id=user.region_id)
    db_session.add_all([mission, activity]); db_session.flush()
    db_session.add_all([models.MissionVerification(user_id=user.id, mission_id=mission.id, mission_date=mission.mission_date, photo_url="/test-only.webp"),
        models.VolunteerCertification(user_id=user.id, volunteer_id=activity.id, content="보고서")])
    db_session.commit()
    for path in ["/missions/verifications", "/users/admin/certifications"]:
        result = client.get(path, headers=headers(admin))
        assert result.status_code == 200
        assert result.json()[0]["user_nickname"] == "제출한 주민"
        assert result.json()[0]["user_email"] == ("provider@example.test" if provider != "LOCAL" and has_email else user.email)
        assert client.get(path, headers=headers(user)).status_code == 403


@pytest.fixture
def email_delivery(monkeypatch):
    from app.routers import account
    sent = []
    monkeypatch.setattr(account, "email_ready", lambda: True)
    monkeypatch.setattr(account, "deliver_safely", lambda email, code, challenge: sent.append((email, code)) or True)
    return sent


def test_social_email_registration_requires_ownership_and_is_one_time(client, db_session, user_factory, email_delivery):
    user = user_factory(email=None); user.login_provider = "KAKAO"; user.email_verified_at = None
    other = user_factory(email="other@example.test")
    db_session.commit()
    request = client.post("/account/email-registration/request", json={"email": "New@Example.Test"}, headers=headers(user))
    assert request.status_code == 200
    db_session.refresh(user); assert user.email is None
    payload = {"email": "new@example.test", "challenge_id": request.json()["challenge_id"], "code": email_delivery[0][1]}
    assert client.post("/account/email-registration/confirm", json=payload, headers=headers(other)).status_code == 400
    assert client.post("/account/email-registration/confirm", json=payload, headers=headers(user)).status_code == 200
    db_session.refresh(user)
    assert user.email == "new@example.test" and user.email_verified_at
    assert user.login_provider == "KAKAO"
    assert client.post("/account/email-registration/confirm", json=payload, headers=headers(user)).status_code == 400


@pytest.mark.parametrize("failure", ["wrong_code", "wrong_email", "collision", "expired", "delivery"])
def test_email_registration_rejects_invalid_confirmation(client, db_session, user_factory, email_delivery, monkeypatch, failure):
    from datetime import timedelta
    from app.routers import account
    user = user_factory(email=None)
    if failure == "delivery":
        monkeypatch.setattr(account, "deliver_safely", lambda *args: False)
    response = client.post("/account/email-registration/request", json={"email": "new@example.test"}, headers=headers(user))
    if failure == "delivery":
        assert response.status_code == 502
        assert db_session.query(models.AccountChallenge).one().consumed_at
        return
    payload = {"email": "new@example.test", "challenge_id": response.json()["challenge_id"], "code": email_delivery[0][1]}
    if failure == "wrong_code": payload["code"] = "000000" if payload["code"] != "000000" else "111111"
    if failure == "wrong_email": payload["email"] = "different@example.test"
    if failure == "collision": user_factory(email="new@example.test")
    if failure == "expired": db_session.query(models.AccountChallenge).one().expires_at = datetime.utcnow() - timedelta(seconds=1)
    db_session.commit()
    assert client.post("/account/email-registration/confirm", json=payload, headers=headers(user)).status_code in (400, 409)
    db_session.refresh(user); assert user.email is None
