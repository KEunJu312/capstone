"""Isolated SQLite/API regressions; not PostgreSQL concurrency evidence."""
from datetime import datetime, timedelta
from io import BytesIO
from PIL import Image


def valid_png():
    stream = BytesIO()
    Image.new("RGB", (2, 2), "red").save(stream, format="PNG")
    return stream.getvalue()

from pathlib import Path

import pytest
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import models as m
from app.database import Base, get_db
from app.main import app
from app.routers import volunteers, missions, users, shop
from app.security import create_access_token
from app.services.accounts import delete_account


@pytest.fixture
def isolated(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    Path("uploads/missions").mkdir(parents=True)
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        region = m.Region(name="용인시 기흥구")
        db.add(region); db.flush()
        people = []
        for number in range(3):
            person = m.User(region_id=region.id, total_point=0, is_admin=number == 2,
                email_verified_at=datetime.utcnow(), phone_verified_at=datetime.utcnow(),
                identity_reference_hash=str(number) * 64, residence_verified_at=datetime.utcnow(),
                residence_region_id=region.id)
            db.add(person); people.append(person)
        db.commit()
        app.dependency_overrides[get_db] = lambda: db
        app.state.request_limiter.clear()
        try:
            yield db, people, TestClient(app)
        finally:
            app.dependency_overrides.pop(get_db, None)
    engine.dispose()


def auth(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id)})}


def activity(db, owner):
    vol = m.Volunteer(title="활동", content="내용", user_id=owner.id, region_id=owner.region_id,
        location="용인", capacity=10, activity_type="OFFICIAL", reward_point=30,
        start_date=datetime.utcnow() - timedelta(days=1), end_date=datetime.utcnow() + timedelta(days=1))
    db.add(vol); db.commit()
    return vol


def test_approved_activity_cannot_cancel_reapply_or_reward_twice(isolated):
    db, (user, host, admin), client = isolated
    vol = activity(db, host)
    volunteers.apply_volunteer(vol.id, db, user)
    vol.end_date=datetime.utcnow()-timedelta(hours=1);db.commit()
    volunteers.create_certification_with_file(vol.id, "완료", None, db, user)
    cert = db.query(m.VolunteerCertification).one()
    volunteers.approve_certification(cert.id, db, admin)
    for action in (
        lambda: volunteers.cancel_volunteer_application(vol.id, db, user),
        lambda: volunteers.apply_volunteer(vol.id, db, user),
        lambda: volunteers.create_certification_with_file(vol.id, "재인증", None, db, user),
        lambda: volunteers.approve_certification(cert.id, db, admin),
    ):
        with pytest.raises(HTTPException): action()
    assert user.total_point == 30
    assert db.query(m.PointHistory).count() == db.query(m.PointLog).count() == 1
    assert db.query(m.VolunteerCertification).one().status == "APPROVED"


def test_private_status_ignores_spoofed_user_id(isolated):
    db, (owner, stranger, admin), client = isolated
    vol = activity(db, owner)
    post = m.Post(title="의견", content="내용", user_id=owner.id, region_id=owner.region_id)
    db.add(post); db.flush()
    db.add_all([m.VolunteerApplication(volunteer_id=vol.id, user_id=owner.id),
        m.PostLike(post_id=post.id, user_id=owner.id), m.IssueFollow(post_id=post.id, user_id=owner.id)])
    db.commit()
    for path, field, count in ((f"/volunteers/{vol.id}/status", "is_applied", "app_count"),
        (f"/posts/{post.id}/like/status", "liked", "like_count"),
        (f"/posts/{post.id}/follow/status", "following", "scrap_count")):
        for headers in ({}, auth(stranger)):
            response = client.get(path, params={"user_id": owner.id}, headers=headers)
            assert response.status_code == 200
            assert response.json()[field] is False and response.json()[count] == 1
        assert client.get(path, headers=auth(owner)).json()[field] is True


@pytest.mark.parametrize("changes", [{"reward_points": -30}, {"reward_points": 1000000001},
    {"reward_points": True}, {"mission_date": "2026-02-30"}, {"mission_date": "20261027"},
    {"title": "   "}, {"description": "\n "}])
def test_invalid_mission_input(changes):
    with pytest.raises(ValidationError):
        missions.MissionCreateRequest(**{**dict(title="미션", description="내용", reward_points=30,
            mission_date="2026-10-27"), **changes})


def test_daily_mission_db_uniqueness(isolated):
    db, people, client = isolated
    for _ in range(2):
        db.add(m.DailyMission(title="미션", description="내용", mission_date="2026-10-27"))
    with pytest.raises(IntegrityError): db.commit()
    db.rollback()


@pytest.mark.parametrize("kind", ["mission", "volunteer"])
def test_certification_image_access_and_withdraw_cleanup(isolated, kind):
    db, (owner, other, admin), client = isolated
    name = ("missions/" if kind == "mission" else "") + "a" * 32 + ".png"
    path = Path("uploads") / name
    path.write_bytes(b"\x89PNG\r\n\x1a\nimage")
    url = "/uploads/" + name
    if kind == "mission":
        mission = m.DailyMission(title="미션", description="내용", mission_date="2026-10-27")
        db.add(mission); db.flush()
        db.add(m.MissionVerification(mission_id=mission.id, user_id=owner.id, photo_url=url, mission_date=mission.mission_date))
    else:
        vol = activity(db, other)
        db.add(m.VolunteerCertification(volunteer_id=vol.id, user_id=owner.id, content="내용", image_url=url))
    db.commit()
    assert client.get(url).status_code == 401
    assert client.get(url, headers=auth(other)).status_code == 404
    for person in (owner, admin):
        response = client.get(url, headers=auth(person))
        assert response.status_code == 200
        assert response.headers["cache-control"] == "private, no-store"
    delete_account(db, owner.id)
    assert not path.exists()
    assert client.get(url, headers=auth(admin)).status_code == 404


def test_cancel_pending_and_rejected_resubmit_clean_files(isolated):
    db, (owner, host, admin), client = isolated
    vol = activity(db, host)
    volunteers.apply_volunteer(vol.id, db, owner)
    # Preserve cancellation cleanup for legacy reports created before the activity ended.
    legacy=Path('uploads')/('a'*32+'.png');legacy.write_bytes(valid_png())
    db.add(m.VolunteerCertification(volunteer_id=vol.id,user_id=owner.id,content='legacy',image_url='/'+legacy.as_posix()));db.commit()
    volunteers.cancel_volunteer_application(vol.id,db,owner)
    assert not legacy.exists()
    volunteers.apply_volunteer(vol.id,db,owner)
    vol.end_date=datetime.utcnow()-timedelta(hours=1);db.commit()
    def submit():
        volunteers.create_certification_with_file(vol.id, "내용",
            UploadFile(filename="photo.png", file=BytesIO(valid_png())), db, owner)
    submit()
    cert = db.query(m.VolunteerCertification).one()
    old = Path(cert.image_url.lstrip("/"))
    volunteers.reject_certification(cert.id, "다시 제출", db, admin)
    volunteers.update_certification(vol.id,cert.revision,"보완",UploadFile(filename='new.png',file=BytesIO(valid_png())),db,owner)
    assert not old.exists()
    new = Path(db.query(m.VolunteerCertification).one().image_url.lstrip("/"))
    with pytest.raises(HTTPException): volunteers.cancel_volunteer_application(vol.id, db, owner)
    assert new.exists()


def test_mission_resubmission_cleans_old_file(isolated):
    db, (owner, other, admin), client = isolated
    mission = m.DailyMission(title="미션", description="내용", mission_date=missions.get_kst_today_str())
    db.add(mission); db.commit()
    def submit():
        missions.verify_mission(mission.id, UploadFile(filename="a.png", file=BytesIO(valid_png())), db, owner)
    submit()
    row = db.query(m.MissionVerification).one()
    old = Path(row.photo_url.lstrip("/"))
    missions.reject_mission(row.id, "재제출", db, admin)
    submit()
    assert not old.exists() and db.query(m.MissionVerification).one().status == "PENDING"


def test_public_images_and_path_guards(isolated):
    db, people, client = isolated
    path = Path("uploads/post_" + "b" * 32 + ".png")
    path.write_bytes(b"image")
    assert client.get("/" + path.as_posix()).status_code == 200
    for url in ("/uploads/.env", "/uploads/missions/../.env", "/uploads/unknown.png"):
        assert client.get(url).status_code == 404


def test_no_duplicate_routes():
    registered = [(route.path, method) for route in app.routes for method in getattr(route, "methods", [])]
    assert len(registered) == len(set(registered))


def test_coupon_pages_use_one_join_query(isolated):
    db, (owner, other, admin), client = isolated
    product = m.Product(name="쿠폰", description="내용", price=10)
    db.add(product); db.flush()
    db.add_all([m.Purchase(user_id=owner.id, product_id=product.id) for _ in range(3)])
    db.commit()
    statements = []
    def record(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"): statements.append(statement)
    owner.id  # expire-on-commit refresh outside measured work
    event.listen(db.bind, "before_cursor_execute", record)
    try:
        first = shop.get_my_coupons(db, owner, page=1, limit=2)
        second = shop.get_my_coupons(db, owner, page=2, limit=2)
    finally:
        event.remove(db.bind, "before_cursor_execute", record)
    assert len(first) == 2 and len(second) == 1 and len(statements) == 2
    assert {p["id"] for p in first}.isdisjoint(p["id"] for p in second)
