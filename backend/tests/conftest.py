import os
from pathlib import Path
import sys
from datetime import datetime, timedelta
import secrets

import pytest
from dotenv import dotenv_values
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session


BACKEND_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_ROOT))

for key, value in dotenv_values(BACKEND_ROOT / ".env").items():
    if value is not None:
        os.environ.setdefault(key, value)

configured_url = make_url(os.environ["DATABASE_URL"])
if configured_url.get_backend_name() != "postgresql":
    raise RuntimeError("Integration tests require the existing PostgreSQL database.")
if configured_url.database != "ourtown":
    raise RuntimeError("Tests are restricted to the existing 'ourtown' database.")

# The compose service name "db" resolves inside Docker; tests run on the host.
if configured_url.host == "db":
    configured_url = configured_url.set(host="127.0.0.1", port=5432)
os.environ["DATABASE_URL"] = configured_url.render_as_string(hide_password=False)
os.environ["SECRET_KEY"] = os.environ.get("SECRET_KEY") or "local-test-signing-key"
os.environ.setdefault("FRONTEND_URL", "http://127.0.0.1:3101")
os.environ["PYTHONPATH"] = str(BACKEND_ROOT)

from app import models  # noqa: E402,F401
from app.database import get_db  # noqa: E402
from app.security import hash_password  # noqa: E402

engine = create_engine(
    os.environ["DATABASE_URL"],
    pool_pre_ping=True,
    connect_args={"connect_timeout": 5},
)


@pytest.fixture
def db_session():
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield session
    finally:
        session.close()
        if transaction.is_active:
            transaction.rollback()
        connection.close()


@pytest.fixture
def client(db_session):
    import importlib

    from fastapi.testclient import TestClient

    previous_directory = Path.cwd()
    os.chdir(BACKEND_ROOT)
    try:
        app = importlib.import_module("app.main").app
    finally:
        os.chdir(previous_directory)

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        # Do not enter the lifespan context: that starts scheduled jobs which
        # synchronize external catalogues and write outside the test transaction.
        app.state.request_limiter.clear()
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def signup_consent(db_session, signup_identity_ticket):
    """Seed an already verified email; delivery/confirmation have separate API tests."""
    from types import SimpleNamespace
    from app.account_flows import issue_flow, digest, POLICY_VERSION
    def verified(email):
        _, ticket = issue_flow(db_session, SimpleNamespace(client=None), 'SIGNUP_READY', digest(email.strip().lower()))
        return dict(email_ticket=ticket, identity_ticket=signup_identity_ticket(ticket), terms_accepted=True, privacy_accepted=True, policy_version=POLICY_VERSION)
    return verified


@pytest.fixture
def region(db_session):
    region = db_session.query(models.Region).filter_by(name="경기도 용인시 기흥구").first()
    if region:
        return region
    region = models.Region(name="경기도 용인시 기흥구")
    db_session.add(region)
    db_session.flush()
    return region


@pytest.fixture
def user_factory(db_session, region):
    def create_user(
        *,
        email="resident@example.test",
        nickname="테스트 주민",
        is_admin=False,
        total_point=0,
    ):
        user = models.User(
            email=email,
            password=hash_password("Test-password-123!"),
            region_id=region.id,
            nickname=nickname,
            is_admin=is_admin,
            total_point=total_point,
            email_verified_at=datetime.utcnow(), phone_verified_at=datetime.utcnow(), identity_reference_hash=secrets.token_hex(32),
            residence_verified_at=datetime.utcnow(), residence_region_id=region.id,
        )
        db_session.add(user)
        db_session.flush()
        return user

    return create_user


@pytest.fixture
def verified_signup_payload(db_session, region, signup_identity_ticket):
    from app.account_flows import digest
    def payload(email, **overrides):
        flow_id, nonce = secrets.token_hex(16), secrets.token_hex(32)
        db_session.add(models.AccountChallenge(id=flow_id, purpose="SIGNUP_READY", target_hash=digest(digest(email)),
            request_hash=digest("test-fixture"), code_hash=digest(flow_id + nonce), expires_at=datetime.utcnow() + timedelta(minutes=10)))
        db_session.flush()
        return {"email": email, "password": "Test-password-123!", "nickname": "테스트이웃", "region_id": region.id,
            "email_ticket": flow_id + "." + nonce, "identity_ticket": signup_identity_ticket(flow_id + "." + nonce), "terms_accepted": True, "privacy_accepted": True, "policy_version": "2026-10-27", **overrides}
    return payload


@pytest.fixture
def signup_identity_ticket(db_session):
    """Server-only fixture: model a successfully verified LIVE identity, not SDK input."""
    from types import SimpleNamespace
    from app.account_flows import issue_flow, digest
    def create(credential, reference=None, phone=None):
        reference = reference or secrets.token_hex(32)
        _, ticket = issue_flow(db_session, SimpleNamespace(client=None), "SIGNUP_IDENTITY_READY", reference,
            context={"credential_hash": digest(credential), "reference": reference,
                "phone": phone or "010" + str(secrets.randbelow(100000000)).zfill(8)})
        return ticket
    return create
