from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import jwt
import pytest
from fastapi import HTTPException

from app import models, security
from app.dependencies import get_current_admin
from app.schemas import PostCreate


def test_password_hash_verifies_original_password():
    password = "Test-password-123!"

    assert security.verify_password(password, security.hash_password(password))


def test_password_hash_uses_a_unique_salt():
    first = security.hash_password("same password")
    second = security.hash_password("same password")

    assert first != second
    assert security.verify_password("same password", first)
    assert security.verify_password("same password", second)


def test_password_verification_rejects_a_different_password():
    assert not security.verify_password(
        "wrong password", security.hash_password("correct password")
    )


def test_access_token_preserves_claims_and_adds_one_day_expiry():
    before = datetime.now(timezone.utc)
    token = security.create_access_token({"sub": "42", "region_id": 7})
    after = datetime.now(timezone.utc)

    payload = jwt.decode(token, security.SECRET_KEY, algorithms=[security.ALGORITHM])
    expires = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)

    assert payload["sub"] == "42"
    assert payload["region_id"] == 7
    expected_lifetime = security.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    assert abs((expires - before).total_seconds() - expected_lifetime) < 1
    assert expires <= after + timedelta(seconds=expected_lifetime)


@pytest.mark.parametrize(
    ("user", "expected"),
    [
        (SimpleNamespace(is_admin=True, email="member@example.test"), True),
        (SimpleNamespace(is_admin=True, email="admin@test.com"), True),
    ],
)
def test_admin_dependency_accepts_configured_administrators(user, expected):
    assert get_current_admin(user) is user


@pytest.mark.parametrize("email", ["member@example.test", "admin@test.com"])
def test_admin_dependency_rejects_regular_member(email):
    with pytest.raises(HTTPException) as error:
        get_current_admin(SimpleNamespace(is_admin=False, email=email))

    assert getattr(error.value, "status_code", None) == 403


def test_community_post_schema_has_safe_defaults():
    post = PostCreate(title="동네 소식", content="이웃에게 전하는 이야기")

    assert post.post_type == "GENERAL"
    assert post.is_notice is False
    assert post.is_anonymous is False