from datetime import datetime, timedelta
import pytest
from app import models
from app.account_flows import POLICY_VERSION, digest, issue_flow
from app.services.accounts import delete_account
from app.services.oauth import issue_grant, BROWSER_COOKIE
from types import SimpleNamespace

CONSENT = dict(terms_accepted=True, privacy_accepted=True, policy_version=POLICY_VERSION)
CONFIG = dict(store="test-store", channel="live-channel", mode="live", frontend="https://example.test")


def test_signup_requires_single_use_identity_bound_to_signup_credential(client, db_session, verified_signup_payload, signup_identity_ticket):
    first = verified_signup_payload("first@example.test")
    absent = {k:v for k,v in first.items() if k != "identity_ticket"}
    assert client.post("/auth/signup", json=absent).status_code == 403
    assert client.post("/auth/signup", json={**absent,"is_admin":True}).status_code == 422
    other = verified_signup_payload("other@example.test")
    assert client.post("/auth/signup", json={**first, "identity_ticket":other["identity_ticket"]}).status_code == 400
    assert client.post("/auth/signup", json=first).status_code == 201
    saved = db_session.query(models.User).filter_by(email=first["email"]).one()
    assert saved.identity_reference_hash and saved.phone_verified_at and saved.phone_number
    assert client.post("/auth/signup", json={**other, "identity_ticket":first["identity_ticket"]}).status_code == 400
    attempt = verified_signup_payload("again@example.test")
    attempt["identity_ticket"] = signup_identity_ticket(attempt["email_ticket"], reference=saved.identity_reference_hash)
    assert client.post("/auth/signup", json=attempt).status_code == 409
    assert db_session.query(models.User).count() == 1


@pytest.mark.parametrize("provider", ["KAKAO", "NAVER"])
def test_identity_is_shared_across_providers_and_thirty_day_boundary(client, db_session, user_factory, region, signup_identity_ticket, provider, monkeypatch):
    user = user_factory()
    reference = user.identity_reference_hash
    browser = "test-browser-binding"
    client.cookies.set(BROWSER_COOKIE, browser)
    def payload():
        ticket = issue_grant(db_session, "signup", browser, {"provider":provider,"social_id":"new-provider-person","nickname":"새이웃"})
        identity = signup_identity_ticket(ticket, reference=reference)
        return {**CONSENT,"ticket":ticket,"identity_ticket":identity,"nickname":"새이웃","region_id":region.id}
    assert client.post("/auth/social/signup", json=payload()).status_code == 409
    delete_account(db_session, user.id)
    row = db_session.query(models.Withdrawal).one()
    assert row.identity_hash == reference
    assert row.rejoin_available_at == row.withdrawn_at + timedelta(days=30)
    assert client.post("/auth/social/signup", json=payload()).status_code == 403
    from app.services import withdrawals
    fixed_now = datetime.utcnow()
    class Clock(datetime):
        @classmethod
        def utcnow(cls): return fixed_now
    monkeypatch.setattr(withdrawals,"datetime",Clock)
    row.rejoin_available_at = fixed_now + timedelta(microseconds=1)
    db_session.flush()
    assert client.post("/auth/social/signup", json=payload()).status_code == 403
    row.rejoin_available_at = fixed_now
    db_session.flush()
    assert client.post("/auth/social/signup", json=payload()).status_code == 200
    assert db_session.query(models.User).one().identity_reference_hash == reference


def test_identity_registration_checks_server_result_and_test_mode(client, db_session, verified_signup_payload, monkeypatch):
    from app.routers import signup_identity as module
    signup = verified_signup_payload("proof@example.test")
    monkeypatch.setattr(module,"identity_config",lambda:CONFIG)
    request = client.post("/auth/signup/identity/request", json={**CONSENT,"email_ticket":signup["email_ticket"]})
    assert request.status_code == 200
    proof=request.json()
    monkeypatch.setattr(module,"fetch_identity",lambda *args:("01012345678","a"*64,False))
    confirmed=client.post("/auth/signup/identity/confirm",json={"ticket":proof["ticket"]})
    assert confirmed.status_code==200 and confirmed.json()["verified"]
    assert "01012345678" not in confirmed.text and "a"*64 not in confirmed.text
    assert client.post("/auth/signup/identity/confirm",json={"ticket":proof["ticket"]}).status_code==400
    signup["identity_ticket"]=confirmed.json()["signup_identity_ticket"]
    assert client.post("/auth/signup",json=signup).status_code==201
    other=verified_signup_payload("test@example.test")
    request=client.post("/auth/signup/identity/request",json={**CONSENT,"email_ticket":other["email_ticket"]})
    monkeypatch.setattr(module,"fetch_identity",lambda *args:(None,None,True))
    assert client.post("/auth/signup/identity/confirm",json={"ticket":request.json()["ticket"]}).status_code==400
    assert db_session.query(models.User).count()==1
    monkeypatch.setattr(module,"identity_config",lambda:{**CONFIG,"mode":"test"})
    assert client.post("/auth/signup/identity/request",json={**CONSENT,"email_ticket":other["email_ticket"]}).status_code==200


def test_test_channel_signup_persists_phone_method_and_blocks_duplicate(client, db_session, verified_signup_payload, monkeypatch):
    from app.routers import signup_identity as module
    monkeypatch.setattr(module, "identity_config", lambda: {**CONFIG, "mode": "test"})
    monkeypatch.setattr(module, "fetch_identity", lambda *args: ("01000000000", "b"*64, True))
    signup = verified_signup_payload("test-phone@example.test")
    requested = client.post("/auth/signup/identity/request", json={**CONSENT, "email_ticket": signup["email_ticket"]})
    assert requested.status_code == 200 and requested.json()["test_mode"]
    confirmed = client.post("/auth/signup/identity/confirm", json={"ticket": requested.json()["ticket"]})
    assert confirmed.status_code == 200 and confirmed.json()["verified"]
    signup["identity_ticket"] = confirmed.json()["signup_identity_ticket"]
    assert client.post("/auth/signup", json=signup).status_code == 201
    saved = db_session.query(models.User).one()
    assert saved.identity_verification_method == "TEST_PHONE" and saved.phone_verified_at
    other = verified_signup_payload("test-phone-duplicate@example.test")
    other["identity_ticket"] = signup["identity_ticket"]
    assert client.post("/auth/signup", json=other).status_code == 400
    requested = client.post("/auth/signup/identity/request", json={**CONSENT, "email_ticket": other["email_ticket"]})
    assert client.post("/auth/signup/identity/confirm", json={"ticket": requested.json()["ticket"]}).status_code == 409
    delete_account(db_session, saved.id)
    assert client.post("/auth/signup/identity/confirm", json={"ticket": requested.json()["ticket"]}).status_code == 403


def test_social_identity_request_is_browser_bound(client, db_session, monkeypatch):
    from app.routers import signup_identity as module
    monkeypatch.setattr(module,"identity_config",lambda:CONFIG)
    ticket=issue_grant(db_session,"signup","right-browser",{"provider":"KAKAO","social_id":"person","nickname":"이웃"})
    db_session.commit()
    assert client.post("/auth/signup/identity/request",json={**CONSENT,"social_ticket":ticket}).status_code==401
    client.cookies.set(BROWSER_COOKIE,"right-browser")
    assert client.post("/auth/signup/identity/request",json={**CONSENT,"social_ticket":ticket}).status_code==200
