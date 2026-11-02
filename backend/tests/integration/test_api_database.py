from datetime import datetime, timedelta

from app import models
from app.routers.missions import get_kst_today_str


def login(client, user):
    response = client.post(
        "/auth/login",
        json={"email": user.email, "password": "Test-password-123!"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}", "Idempotency-Key": __import__("uuid").uuid4().hex}


def test_signup_login_and_current_user_read_persist_password_hash(
    client, db_session, region, verified_signup_payload
):
    signup = client.post(
        "/auth/signup",
        json={
            **verified_signup_payload("signup@example.test"),
            "email": "signup@example.test",
            "password": "Test-password-123!",
            "region_id": region.id,
            "nickname": "새 주민",
        },
    )
    assert signup.status_code == 201
    saved_user = db_session.query(models.User).filter_by(email="signup@example.test").one()
    assert saved_user.password != "Test-password-123!"

    token = login(client, saved_user)
    profile = client.get("/users/me", headers=token)
    assert profile.status_code == 200
    assert profile.json()["email"] == saved_user.email
    assert profile.json()["nickname"] == "새 주민"


def test_signup_rejects_duplicate_email_and_unknown_region(client, region, verified_signup_payload):
    payload = {
        **verified_signup_payload("duplicate@example.test"),
        "email": "duplicate@example.test",
        "password": "Test-password-123!",
        "region_id": region.id,
        "nickname": "주민",
    }
    assert client.post("/auth/signup", json=payload).status_code == 201
    payload.update(verified_signup_payload("duplicate@example.test"))
    assert client.post("/auth/signup", json=payload).status_code == 409

    payload["email"] = "unknown-region@example.test"
    payload.update(verified_signup_payload("unknown-region@example.test"))
    payload["region_id"] = 99999999
    assert client.post("/auth/signup", json=payload).status_code == 400


def test_issue_post_is_saved_searchable_and_notice_is_admin_only(
    client, db_session, user_factory
):
    resident = user_factory()
    resident_headers = login(client, resident)
    created = client.post(
        "/posts",
        headers=resident_headers,
        json={
            "title": "안전한 보행로 제안",
            "content": "횡단보도 조명을 개선해 주세요.",
            "post_type": "ISSUE",
            "issue_brief": {"location": "횡단보도", "observed_on": "2026-01-01"},
        },
    )
    assert created.status_code == 200
    assert created.json()["issue_status"] == "REVIEW"

    stored = db_session.query(models.Post).filter_by(title="안전한 보행로 제안").one()
    listing = client.get(
        "/posts", params={"region_id": resident.region_id, "post_type": "ISSUE"}
    )
    assert listing.status_code == 200
    assert listing.json()["total_count"] == 1
    assert listing.json()["items"][0]["id"] == stored.id

    forbidden_notice = client.post(
        "/posts",
        headers=resident_headers,
        json={"title": "공지", "content": "관리자 전용", "is_notice": True},
    )
    assert forbidden_notice.status_code == 403

    admin = user_factory(email="admin@example.test", is_admin=True)
    notice = client.post(
        "/posts",
        headers=login(client, admin),
        json={"title": "테스트 공지", "content": "관리자가 등록", "is_notice": True},
    )
    assert notice.status_code == 200
    assert notice.json()["is_notice"] is True


def test_volunteer_application_enforces_capacity_and_duplicate_rules(
    client, db_session, user_factory
):
    host = user_factory()
    first_resident = user_factory(email="first@example.test")
    second_resident = user_factory(email="second@example.test")
    volunteer = models.Volunteer(
        title="동네 환경 정리",
        content="공원 주변을 함께 정리합니다.",
        location="테스트 공원",
        capacity=1,
        start_date=datetime.utcnow() - timedelta(days=1),
        end_date=datetime.utcnow() + timedelta(days=1),
        activity_type="COMMUNITY",
        reward_point=0,
        status="RECRUITING",
        user_id=host.id,
        region_id=host.region_id,
    )
    db_session.add(volunteer)
    db_session.flush()

    first_headers = login(client, first_resident)
    applied = client.post(f"/volunteers/{volunteer.id}/apply", headers=first_headers)
    assert applied.status_code == 200
    assert db_session.query(models.VolunteerApplication).filter_by(
        volunteer_id=volunteer.id, user_id=first_resident.id
    ).one()
    assert client.post(
        f"/volunteers/{volunteer.id}/apply", headers=first_headers
    ).status_code == 400
    assert client.post(
        f"/volunteers/{volunteer.id}/apply",
        headers=login(client, second_resident),
    ).status_code == 400


def test_mission_approval_awards_points_and_records_side_effects(
    client, db_session, user_factory
):
    resident = user_factory(total_point=10)
    admin = user_factory(email="admin@example.test", is_admin=True)
    mission = models.DailyMission(
        title="재활용 분리배출",
        description="분리배출을 실천합니다.",
        reward_points=35,
        mission_date=get_kst_today_str(),
        is_active=True,
    )
    db_session.add(mission)
    db_session.flush()
    verification = models.MissionVerification(
        mission_id=mission.id,
        user_id=resident.id,
        photo_url="/uploads/test-proof.jpg",
        mission_date=mission.mission_date,
        status="PENDING",
    )
    db_session.add(verification)
    db_session.flush()

    approved = client.post(
        f"/missions/verifications/{verification.id}/approve",
        headers=login(client, admin),
    )
    assert approved.status_code == 200
    db_session.refresh(resident)
    db_session.refresh(verification)
    assert resident.total_point == 45
    assert verification.status == "APPROVED"
    assert db_session.query(models.PointHistory).filter_by(user_id=resident.id).count() == 1
    assert db_session.query(models.PointLog).filter_by(user_id=resident.id).count() == 1
    assert db_session.query(models.Notification).filter_by(user_id=resident.id).count() == 1

    duplicate = client.post(
        f"/missions/verifications/{verification.id}/approve",
        headers=login(client, admin),
    )
    assert duplicate.status_code == 400
    db_session.refresh(resident)
    assert resident.total_point == 45


def test_product_redemption_updates_points_purchase_and_coupon(
    client, db_session, user_factory
):
    resident = user_factory(total_point=100)
    product = models.Product(
        name="테스트 쿠폰",
        description="교환 검증용 상품",
        price=40,
        category="COUPON",
        is_active=True,
    )
    db_session.add(product)
    db_session.flush()

    response = client.post(
        f"/shop/products/{product.id}/buy", headers=login(client, resident)
    )
    assert response.status_code == 200
    db_session.refresh(resident)
    purchase = db_session.query(models.Purchase).filter_by(user_id=resident.id).one()
    assert resident.total_point == 60
    assert purchase.total_amount == 40
    assert purchase.remaining_balance == 40

    coupons = client.get("/shop/my-coupons", headers=login(client, resident))
    assert coupons.status_code == 200
    assert coupons.json()[0]["remaining_balance"] == 40
    assert db_session.query(models.PointHistory).filter_by(
        user_id=resident.id, amount=-40
    ).count() == 1


def test_protected_endpoint_rejects_missing_and_invalid_tokens(client):
    assert client.get("/users/me").status_code == 401
    assert client.get(
        "/users/me", headers={"Authorization": "Bearer not-a-valid-token"}
    ).status_code == 401
