"""Regression coverage for GitHub issues #117 through #122 and #124."""
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from app import models
from app.security import create_access_token


def auth(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id)})}


def activity(**changes):
    now = datetime.utcnow()
    return {"title": "주민 활동", "content": "함께 공원을 정리합니다.", "location": "공원",
            "capacity": 3, "expected_minutes": 60, "start_date": (now - timedelta(days=1)).isoformat(),
            "end_date": (now + timedelta(days=1)).isoformat(), **changes}


@pytest.mark.parametrize("field", ["title", "content", "location"])
@pytest.mark.parametrize("blank", ["   ", "\t\n", "\u3000"])
def test_activity_rejects_blank_create_and_update(client, db_session, user_factory, field, blank):
    user = user_factory()
    before = db_session.query(models.Volunteer).count()
    assert client.post("/volunteers", headers=auth(user), json=activity(**{field: blank})).status_code == 422
    assert db_session.query(models.Volunteer).count() == before
    created = client.post("/volunteers", headers=auth(user), json=activity()).json()
    response = client.patch(f"/volunteers/{created['id']}", headers=auth(user), json={field: blank})
    assert response.status_code == 422
    assert client.get(f"/volunteers/{created['id']}").json()[field] == created[field]


def test_activity_trims_valid_input_and_preserves_omitted_update_fields(client, user_factory):
    user = user_factory()
    created = client.post("/volunteers", headers=auth(user), json=activity(title="  주민 활동  ")).json()
    assert created["title"] == "주민 활동"
    response = client.patch(f"/volunteers/{created['id']}", headers=auth(user), json={"content": "  새 내용  "})
    assert response.status_code == 200
    assert response.json()["content"] == "새 내용"
    assert response.json()["title"] == created["title"]


def test_capacity_update_cannot_displace_existing_applicants(client, db_session, user_factory):
    owner = user_factory()
    others = [user_factory(email=f"capacity-{i}@example.test") for i in range(2)]
    created = client.post("/volunteers", headers=auth(owner), json=activity()).json()
    path = f"/volunteers/{created['id']}"
    for user in others:
        assert client.post(path + "/apply", headers=auth(user)).status_code == 200
    response = client.patch(path, headers=auth(owner), json={"capacity": 1, "title": "저장되면 안 됨"})
    assert response.status_code == 400
    assert client.get(path).json()["capacity"] == 3
    assert client.get(path).json()["title"] == created["title"]
    for capacity in (2, 3):
        assert client.patch(path, headers=auth(owner), json={"capacity": capacity}).status_code == 200
    assert {row.user_id for row in db_session.query(models.VolunteerApplication).filter_by(volunteer_id=created['id'])} == {user.id for user in others}


def test_host_cannot_apply_but_other_resident_can(client, db_session, user_factory):
    owner = user_factory()
    other = user_factory(email="applicant@example.test")
    created = client.post("/volunteers", headers=auth(owner), json=activity()).json()
    path = f"/volunteers/{created['id']}"
    response = client.post(path + "/apply", headers=auth(owner))
    assert response.status_code == 400
    assert "본인이 등록한 활동" in response.json()["detail"]
    assert db_session.query(models.VolunteerApplication).filter_by(volunteer_id=created['id']).count() == 0
    assert client.post(path + "/apply", headers=auth(other)).status_code == 200
    assert client.post(path + "/apply", headers=auth(other)).status_code == 400


def test_activity_links_only_existing_life_opinions(client, db_session, user_factory):
    user = user_factory()
    posts = [models.Post(title="연결 확인", content="내용", user_id=user.id,
                        region_id=user.region_id, post_type=kind) for kind in ("GENERAL", "ISSUE")]
    db_session.add_all(posts); db_session.flush()
    before = db_session.query(models.Volunteer).count()
    for invalid_id in (999999999, posts[0].id):
        assert client.post("/volunteers", headers=auth(user), json=activity(issue_id=invalid_id)).status_code == 422
    assert db_session.query(models.Volunteer).count() == before
    for issue_id in (posts[1].id, None):
        response = client.post("/volunteers", headers=auth(user), json=activity(issue_id=issue_id))
        assert response.status_code == 200
        assert response.json()["issue_id"] == issue_id


def test_product_rejects_blank_name_and_preserves_price_validation(client, db_session, user_factory):
    admin = user_factory(is_admin=True)
    product = {"name": "  동네 상품  ", "description": "  상품 설명  ", "price": 10, "category": "MANUAL_COUPON"}
    before = db_session.query(models.Product).count()
    for blank in ("   ", "\t\n", "\u3000"):
        assert client.post("/shop/products", headers=auth(admin), json={**product, "name": blank}).status_code == 422
    assert client.post("/shop/products", headers=auth(admin), json={**product, "price": -1}).status_code == 422
    assert db_session.query(models.Product).count() == before
    response = client.post("/shop/products", headers=auth(admin), json=product)
    assert response.status_code == 200
    assert response.json()["name"] == "동네 상품"
    assert response.json()["description"] == product["description"]
    product_id = response.json()["id"]
    assert client.put(f"/shop/products/{product_id}", headers=auth(admin), json={**product, "name": "   "}).status_code == 422
    updated = client.put(f"/shop/products/{product_id}", headers=auth(admin), json={**product, "name": "새 상품", "description": ""})
    assert updated.status_code == 200
    assert updated.json()["name"] == "새 상품"


@pytest.mark.parametrize("stamp", [datetime(2026, 11, 4, 5, 12, 54), datetime(2026, 11, 4, 15, 30)])
def test_ticket_and_reply_timestamps_include_utc_for_all_readers(client, db_session, user_factory, stamp):
    resident = user_factory()
    admin = user_factory(email="support-admin@example.test", is_admin=True)
    created = client.post("/support/tickets", headers=auth(resident), json={"category": "BUG", "title": "시각 확인", "content": "문의 내용"})
    assert created.status_code == 200
    assert datetime.fromisoformat(created.json()["created_at"]).utcoffset() == timedelta(0)
    ticket_id = created.json()["id"]
    assert client.post(f"/support/admin/tickets/{ticket_id}/replies", headers=auth(admin), json={"content": "답변 내용"}).status_code == 200
    ticket = db_session.get(models.SupportTicket, ticket_id)
    ticket.created_at = ticket.updated_at = stamp
    reply = db_session.query(models.SupportReply).filter_by(ticket_id=ticket_id).one()
    reply.created_at = stamp
    db_session.flush()
    for user, listing in ((resident, "/support/tickets"), (admin, "/support/admin/tickets")):
        rows = client.get(listing, headers=auth(user)).json()
        listed = next(row for row in rows if row["id"] == ticket_id)
        detail = client.get(f"/support/tickets/{ticket_id}", headers=auth(user)).json()
        for value in (listed["created_at"], listed["updated_at"], detail["created_at"], detail["replies"][0]["created_at"]):
            parsed = datetime.fromisoformat(value)
            assert parsed.utcoffset() == timedelta(0)
            assert parsed == stamp.replace(tzinfo=timezone.utc)
            assert parsed.astimezone(ZoneInfo("Asia/Seoul")).replace(tzinfo=None) == stamp + timedelta(hours=9)
    assert ticket.created_at == stamp  # Existing naive UTC storage is not rewritten.


@pytest.mark.parametrize("stamp", [
    datetime(2026, 11, 4, 14, 59), datetime(2026, 11, 4, 15),
    datetime(2026, 11, 4, 15, 30), datetime(2026, 12, 31, 15),
])
def test_notice_timestamps_keep_utc_across_create_list_and_update(client, db_session, user_factory, stamp):
    admin = user_factory(is_admin=True)
    payload = {"title": "공지 날짜 확인", "content": "한국 시간 경계를 확인합니다.", "pinned": True}
    response = client.post("/support/admin/notices", headers=auth(admin), json=payload)
    assert response.status_code == 200
    assert datetime.fromisoformat(response.json()["created_at"]).utcoffset() == timedelta(0)
    row = db_session.get(models.PlatformNotice, response.json()["id"])
    row.created_at = row.updated_at = stamp
    db_session.flush()
    listed = next(item for item in client.get("/support/notices").json() if item["id"] == row.id)
    for field in ("created_at", "updated_at"):
        parsed = datetime.fromisoformat(listed[field])
        assert parsed.utcoffset() == timedelta(0)
        assert parsed.astimezone(ZoneInfo("Asia/Seoul")).replace(tzinfo=None) == stamp + timedelta(hours=9)
    db_session.refresh(row)
    assert row.created_at == row.updated_at == stamp
    updated = client.put(f"/support/admin/notices/{row.id}", headers=auth(admin), json={**payload, "title": "수정된 공지"})
    assert updated.status_code == 200
    assert updated.json()["title"] == "수정된 공지"
    assert updated.json()["pinned"] is True
    for field in ("created_at", "updated_at"):
        assert datetime.fromisoformat(updated.json()[field]).utcoffset() == timedelta(0)
    db_session.refresh(row)
    assert row.created_at == stamp
