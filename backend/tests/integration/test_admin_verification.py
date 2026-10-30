import pytest
from datetime import datetime
from app.security import create_access_token


@pytest.mark.parametrize("admin, expected", [(True, 200), (False, 403)])
def test_only_database_admin_bypasses_email_and_identity_checks(client, db_session, user_factory, admin, expected):
    user = user_factory(is_admin=admin)
    user.email_verified_at = user.phone_verified_at = user.identity_reference_hash = None
    db_session.flush()
    # A forged admin claim must not grant a regular DB user the exemption.
    token = create_access_token({"sub": str(user.id), "is_admin": True})
    response = client.post("/posts", headers={"Authorization": "Bearer " + token},
        json={"title": "인증 면제 확인", "content": "테스트", "post_type": "GENERAL"})
    assert response.status_code == expected
    if admin:
        user.residence_verified_at = None
        db_session.flush()
        allowed = client.post("/posts", headers={"Authorization": "Bearer " + token},
            json={"title": "거주 인증 면제", "content": "테스트", "post_type": "GENERAL"})
        assert allowed.status_code == 200

    user.is_admin = False
    user.email_verified_at = user.phone_verified_at = datetime.utcnow()
    user.identity_reference_hash = "f" * 64
    user.residence_verified_at = None
    db_session.flush()
    denied = client.post("/posts", headers={"Authorization": "Bearer " + token},
        json={"title": "일반 회원 인증 필수", "content": "테스트", "post_type": "GENERAL"})
    assert denied.status_code == 403 and "거주" in denied.json()["message"]

