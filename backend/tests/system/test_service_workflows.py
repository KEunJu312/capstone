from datetime import datetime, timedelta

from app import models
from app.routers.missions import get_kst_today_str
from app.security import hash_password


def login(client, user):
    response = client.post(
        "/auth/login",
        json={"email": user.email, "password": "Test-password-123!"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}", "Idempotency-Key": __import__("uuid").uuid4().hex}


def test_resident_and_administrator_complete_rewards_and_redemption_workflow(
    client, db_session, region, verified_signup_payload
):
    signup = client.post(
        "/auth/signup",
        json={
            **verified_signup_payload("workflow-resident@example.test"),
            "email": "workflow-resident@example.test",
            "password": "Test-password-123!",
            "region_id": region.id,
            "nickname": "참여 주민",
        },
    )
    assert signup.status_code == 201
    resident = db_session.query(models.User).filter_by(
        email="workflow-resident@example.test"
    ).one()
    resident.phone_verified_at = resident.residence_verified_at = datetime.utcnow()
    resident.identity_reference_hash = "f" * 64
    resident.residence_region_id = region.id
    db_session.flush()
    resident_headers = login(client, resident)

    issue = client.post(
        "/posts",
        headers=resident_headers,
        json={
            "title": "동네 횡단보도 개선",
            "content": "야간 보행 안전을 위해 조명이 필요합니다.",
            "post_type": "ISSUE",
            "issue_brief": {"location": "횡단보도", "observed_on": "2026-01-01"},
        },
    )
    assert issue.status_code == 200
    assert issue.json()["issue_status"] == "REVIEW"

    admin = models.User(
        email="workflow-admin@example.test",
        password=hash_password("Test-password-123!"),
        region_id=region.id,
        nickname="테스트 관리자",
        is_admin=True,
    )
    db_session.add(admin)
    db_session.flush()
    admin_headers = login(client, admin)

    volunteer = models.Volunteer(
        title="횡단보도 주변 정리",
        content="현장 점검과 주변 정리를 진행합니다.",
        location="테스트 지역",
        capacity=5,
        start_date=datetime.utcnow() - timedelta(days=1),
        end_date=datetime.utcnow() + timedelta(days=1),
        activity_type="OFFICIAL",
        reward_point=25,
        status="RECRUITING",
        user_id=admin.id,
        region_id=region.id,
        issue_id=issue.json()["id"],
    )
    db_session.add(volunteer)
    db_session.flush()
    application = client.post(
        f"/volunteers/{volunteer.id}/apply", headers=resident_headers
    )
    assert application.status_code == 200

    certification = models.VolunteerCertification(
        volunteer_id=volunteer.id,
        user_id=resident.id,
        content="현장 활동을 완료했습니다.",
        status="PENDING",
    )
    db_session.add(certification)
    db_session.flush()
    cert_review = client.post(
        f"/volunteers/certifications/{certification.id}/approve",
        headers=admin_headers,
    )
    assert cert_review.status_code == 200
    db_session.refresh(resident)
    assert resident.total_point == 25

    mission = models.DailyMission(
        title="동네 환경 실천",
        description="주변 환경을 점검합니다.",
        reward_points=50,
        mission_date=get_kst_today_str(),
        is_active=True,
    )
    db_session.add(mission)
    db_session.flush()
    verification = models.MissionVerification(
        mission_id=mission.id,
        user_id=resident.id,
        photo_url="/uploads/test-workflow.jpg",
        mission_date=mission.mission_date,
        status="PENDING",
    )
    db_session.add(verification)
    db_session.flush()
    mission_review = client.post(
        f"/missions/verifications/{verification.id}/approve",
        headers=admin_headers,
    )
    assert mission_review.status_code == 200
    db_session.refresh(resident)
    assert resident.total_point == 75

    product = models.Product(
        name="주민 교환 쿠폰",
        description="시스템 흐름 확인용",
        price=60,
        category="COUPON",
        is_active=True,
    )
    db_session.add(product)
    db_session.flush()
    redeemed = client.post(
        f"/shop/products/{product.id}/buy", headers=resident_headers
    )
    assert redeemed.status_code == 200
    db_session.refresh(resident)

    assert resident.total_point == 15
    assert db_session.query(models.VolunteerApplication).filter_by(
        volunteer_id=volunteer.id, user_id=resident.id
    ).count() == 1
    assert db_session.query(models.PointHistory).filter_by(user_id=resident.id).count() == 3
    assert db_session.query(models.PointLog).filter_by(user_id=resident.id).count() == 2
    coupon = db_session.query(models.Purchase).filter_by(user_id=resident.id).one()
    assert coupon.total_amount == coupon.remaining_balance == 60
