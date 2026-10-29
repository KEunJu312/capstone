from datetime import datetime, timedelta
import importlib.util
import json
import logging
from pathlib import Path
import uuid

from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import event, text
from sqlalchemy.exc import IntegrityError

from app import models as m
from app.dependencies import get_current_admin
from app.observability import install_observability, logger
from app.security import create_access_token


def auth(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id)})}


def test_comments_reports_and_certifications_have_constant_selects(client, db_session, user_factory):
    owner = user_factory(nickname="작성자")
    other = user_factory(email="other@example.test", nickname="다른 주민")
    admin = user_factory(email="administrator@example.test", is_admin=True)
    post = m.Post(user_id=owner.id, region_id=owner.region_id, title="글", content="본문")
    vol = m.Volunteer(user_id=owner.id, region_id=owner.region_id, title="활동", content="본문",
        location="공원", capacity=20, start_date=datetime.utcnow(), end_date=datetime.utcnow()+timedelta(days=1))
    db_session.add_all([post, vol]); db_session.flush()
    post_id = post.id
    statements = []
    def capture(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)
    connection = db_session.connection()
    event.listen(connection, "before_cursor_execute", capture)
    try:
        counts = []
        for size in (1, 12):
            for i in range(1 if size == 1 else 11):
                db_session.add_all([
                    m.Comment(post_id=post_id, user_id=other.id, content="댓글", is_anonymous=i == 0),
                    m.Report(post_id=post_id if i % 2 == 0 else 99999999, user_id=other.id, reason="신고"),
                    m.VolunteerCertification(volunteer_id=vol.id,
                        user_id=user_factory(email=f"cert-{size}-{i}@example.test").id, content="인증", status="PENDING"),
                ])
            db_session.flush()
            current = []
            for path, headers in [(f"/posts/{post_id}/comments", {}),
                ("/posts/admin/reports", auth(admin)), ("/users/admin/certifications", auth(admin))]:
                statements.clear()
                response = client.get(path, headers=headers)
                assert response.status_code == 200 and len(response.json()) == size
                current.append(len(statements))
                if "comments" in path:
                    assert response.json()[0]["author_nickname"] == "익명 주민"
                if "reports" in path and size > 1:
                    assert any(row["post"] is None for row in response.json())
            counts.append(current)
        assert counts[0] == counts[1] == [1, 2, 2]
    finally:
        event.remove(connection, "before_cursor_execute", capture)


def test_admin_certifications_reject_anonymous_and_non_admin(client, user_factory):
    assert client.get("/users/admin/certifications").status_code == 401
    ordinary = user_factory()
    assert client.get("/users/admin/certifications", headers=auth(ordinary)).status_code == 403
    admin = user_factory(email="administrator@example.test", is_admin=True)
    assert client.get("/users/admin/certifications", headers=auth(admin)).status_code == 200


def test_endpoint_rates_and_debug_log_do_not_leak_raw_paths(monkeypatch):
    app = FastAPI()
    install_observability(app)
    app.dependency_overrides[get_current_admin] = lambda: object()
    @app.get("/items/{item_id}")
    def item(item_id: str):
        return {"ok": True}
    records = []
    previous_level = logger.level
    logger.setLevel(logging.DEBUG)
    monkeypatch.setattr(logger, "debug", records.append)
    monkeypatch.setattr(logger, "warning", records.append)
    try:
        client = TestClient(app)
        client.get("/items/private-marker?code=secret-marker")
        client.get("/items/another-marker")
        client.get("/absent/private-marker?token=secret-marker")
        result = client.get("/admin/api-metrics").json()
        assert result["total"] == 3 and result["success_rate"] == pytest.approx(2/3)
        rows = {(r["method"], r["route"]): r for r in result["endpoints"]}
        assert rows[("GET", "/items/{item_id}")]["total"] == 2
        assert rows[("GET", "/items/{item_id}")]["success_rate"] == 1
        assert rows[("GET", "unmatched")]["failure_rate"] == 1
        assert all(r["success"]+r["failure"] == r["total"] for r in rows.values())
        assert all(json.loads(line)["message"] == "request_completed" for line in records)
        assert not any(marker in " ".join(records) for marker in ("private-marker", "secret-marker", "another-marker"))
    finally:
        logger.setLevel(previous_level)


@pytest.mark.parametrize("legacy", ["valid", "duplicate", "null"])
def test_follow_unique_migration_preserves_legacy_rows(db_session, legacy):
    connection = db_session.connection()
    schema = "follow_test_" + uuid.uuid4().hex
    connection.execute(text(f'CREATE SCHEMA "{schema}"'))
    previous = connection.execute(text("SHOW search_path")).scalar()
    connection.execute(text(f'SET LOCAL search_path TO "{schema}"'))
    connection.execute(text("CREATE TABLE issue_follows (id integer PRIMARY KEY, user_id integer, post_id integer)"))
    connection.execute(text("INSERT INTO issue_follows VALUES (1, 7, 8)"))
    if legacy != "valid":
        connection.execute(text("INSERT INTO issue_follows VALUES (2, :user, 8)"), {"user": None if legacy == "null" else 7})
    spec = importlib.util.spec_from_file_location("follow_migration",
        Path(__file__).parents[2]/"alembic/versions/l912_issue_follow_unique.py")
    migration = importlib.util.module_from_spec(spec); spec.loader.exec_module(migration)
    migration.op = Operations(MigrationContext.configure(connection))
    try:
        if legacy != "valid":
            with pytest.raises(RuntimeError, match="no records were deleted"):
                migration.upgrade()
            assert connection.execute(text("SELECT count(*) FROM issue_follows")).scalar() == 2
        else:
            migration.upgrade(); migration.upgrade()
            for user in (7, None):
                with pytest.raises(IntegrityError), connection.begin_nested():
                    connection.execute(text("INSERT INTO issue_follows VALUES (2, :user, 8)"), {"user": user})
            migration.downgrade()
            connection.execute(text("INSERT INTO issue_follows VALUES (2, 7, 8)"))
    finally:
        connection.execute(text("SELECT set_config('search_path', :path, true)"), {"path": previous})
        connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
