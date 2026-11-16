from datetime import datetime, timedelta
import pytest
from app import models
from app.security import create_access_token


def headers(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id), "sv": user.session_version})}


@pytest.fixture
def case(client, db_session, user_factory):
    owner = user_factory(email="follow-owner@example.test")
    other = user_factory(email="follow-other@example.test")
    admin = user_factory(email="follow-admin@example.test", is_admin=True)
    post = models.Post(title="반복되는 생활 문제", content="통행 불편", user_id=owner.id,
        region_id=owner.region_id, post_type="ISSUE", issue_status="REVIEW", is_notice=False)
    db_session.add(post); db_session.flush()
    path = f"/posts/{post.id}/workspace"
    assert client.put(path + "/brief", headers=headers(owner), json={"location": "공원", "observed_on": "2026-01-01",
        "desired_change": "수거 주기 검토", "revision": 0}).status_code == 200
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    return owner, other, admin, post, path, {"fingerprint": draft["fingerprint"], "revision": 0, "reviews": [],
        "selected_candidate_ref": f"brief:{post.id}", "selection_reason": "반복 발생을 줄이기 위해", "assignee": "진행자", "due_on": "2026-12-01"}


def outcome():
    return {"result": "IMPROVED", "action": "주변 정리와 수거 주기 확인", "before": "입구에 쓰레기가 쌓임",
        "after": "같은 장소에서 통행이 가능함", "observed_on": "2026-01-02", "next_check_on": "2026-01-09"}


def test_same_day_followup_is_allowed_without_accepting_earlier_day(client, case):
    owner, _, _, _, path, _ = case
    result = client.post(path + '/outcomes', headers=headers(owner), json=outcome() | {'next_check_on':'2026-01-02'})
    assert result.status_code == 200, result.text
    assert client.get(path + '/outcomes', headers=headers(owner)).json()['items'][0]['next_check_on'] == '2026-01-02'
    assert client.post(path + '/outcomes', headers=headers(owner), json=outcome() | {'next_check_on':'2026-01-01'}).status_code == 422


def observation(result="IMPROVED"):
    return {"result": result, "content": "같은 장소를 직접 확인함", "observed_on": "2026-01-09"}


def test_review_permissions_versions_conflicts_and_export(client, db_session, case):
    owner, other, admin, post, path, data = case
    assert client.put(path + "/proposal/review", json=data, headers=headers(other)).status_code == 403
    assert client.put(path + "/proposal/review", json=data, headers=headers(owner)).json()["revision"] == 1
    assert client.put(path + "/proposal/review", json=data, headers=headers(admin)).status_code == 409
    current = client.get(path + "/proposal", headers=headers(other)).json()
    assert current["saved_review"]["payload"]["selection_reason"] == data["selection_reason"]
    assert current["can_save"] is False and current["history"][0]["editor_role"] == "작성자"
    assert "user_id" not in current["history"][0]
    assert client.put(path + "/proposal/review", json=data | {"revision": 1}, headers=headers(admin)).status_code == 200
    text = client.post(path + "/proposal/export", json=data, headers=headers(owner)).json()["text"]
    assert "반복 발생을 줄이기 위해" in text and "담당 역할: 진행자" in text
    assert "주민 합의·기관 승인" in text
    db_session.delete(post); db_session.flush()
    assert db_session.query(models.IssueReviewVersion).count() == 0


@pytest.mark.parametrize("field,value", [("selected_candidate_ref", "brief:99999"), ("selection_reason", ""), ("selection_reason", "<b>x</b>"), ("assignee", "x" * 101)])
def test_review_rejects_invalid_decisions(client, case, field, value):
    owner, _, _, _, path, data = case
    assert client.put(path + "/proposal/review", json=data | {field: value}, headers=headers(owner)).status_code == 422


def test_changed_or_hidden_sources_do_not_expose_stored_review(client, db_session, case):
    owner, other, _, _, path, data = case
    client.put(path + "/contributions/CONCERN", headers=headers(other), json={"content": "악취 우려"})
    data["fingerprint"] = client.get(path + "/proposal", headers=headers(owner)).json()["fingerprint"]
    assert client.put(path + "/proposal/review", json=data, headers=headers(owner)).status_code == 200
    db_session.add(models.UserPreference(owner_id=owner.id, target_id=other.id, hidden=True)); db_session.flush()
    saved = client.get(path + "/proposal", headers=headers(owner)).json()["saved_review"]
    assert saved["stale"] is True and saved["payload"] is None
    assert client.put(path + "/proposal/review", json=data | {"revision": 1}, headers=headers(owner)).status_code == 409


def test_resolution_requires_evidence_and_independent_check_and_reopens(client, db_session, case):
    owner, other, admin, post, path, _ = case
    status_path = f"/posts/{post.id}/status"
    assert client.patch(status_path, headers=headers(admin), json={"status": "WRONG"}).status_code == 422
    assert client.patch(status_path, headers=headers(other), json={"status": "RESOLVED"}).status_code == 403
    assert client.patch(status_path, headers=headers(admin), json={"status": "RESOLVED"}).status_code == 409
    assert client.post(path + "/outcomes", headers=headers(other), json=outcome()).status_code == 403
    result = client.post(path + "/outcomes", headers=headers(owner), json=outcome())
    assert result.status_code == 200
    check_path = path + f"/outcomes/{result.json()['id']}/check"
    assert client.put(check_path, headers=headers(owner), json=observation()).status_code == 403
    assert client.patch(status_path, headers=headers(admin), json={"status": "RESOLVED"}).status_code == 409
    before_points = other.total_point
    assert client.put(check_path, headers=headers(other), json=observation()).status_code == 200
    assert client.patch(status_path, headers=headers(admin), json={"status": "RESOLVED", "admin_memo": "전후 기록과 재확인 검토"}).status_code == 200
    history_count = db_session.query(models.IssueHistory).filter_by(post_id=post.id).count()
    assert client.patch(status_path, headers=headers(admin), json={"status": "RESOLVED"}).status_code == 200
    assert db_session.query(models.IssueHistory).filter_by(post_id=post.id).count() == history_count
    assert client.put(check_path, headers=headers(other), json=observation("RECURRED")).status_code == 200
    assert post.issue_status == "PARTICIPATING" and other.total_point == before_points
    assert client.patch(status_path, headers=headers(admin), json={"status": "RESOLVED"}).status_code == 409
    assert db_session.query(models.IssueOutcomeCheck).count() == 1
    data = client.get(path + "/outcomes", headers=headers(other)).json()
    assert data["items"][0]["checks"][0]["mine"] is True
    db_session.delete(post); db_session.flush()
    assert db_session.query(models.IssueOutcome).count() == db_session.query(models.IssueOutcomeCheck).count() == 0


@pytest.mark.parametrize("field,value", [("action", "   "), ("action", "bad\x00text"), ("before", "<script>"), ("after", "x" * 2001), ("observed_on", "2999-01-01"), ("next_check_on", "2026-01-01"), ("result", "WRONG")])
def test_outcome_validation_does_not_write(client, db_session, case, field, value):
    owner, _, _, _, path, _ = case
    assert client.post(path + "/outcomes", headers=headers(owner), json=outcome() | {field: value}).status_code == 422
    assert db_session.query(models.IssueOutcome).count() == 0


def test_old_result_and_expired_identity_cannot_confirm(client, db_session, case):
    owner, other, _, _, path, _ = case
    first = client.post(path + "/outcomes", headers=headers(owner), json=outcome()).json()["id"]
    second = client.post(path + "/outcomes", headers=headers(owner), json=outcome()).json()["id"]
    assert client.put(f"{path}/outcomes/{first}/check", headers=headers(other), json=observation()).status_code == 409
    assert client.put(f"{path}/outcomes/{second}/check", headers=headers(other), json=observation() | {"observed_on": "2026-01-01"}).status_code == 422
    other.residence_verified_at = datetime.utcnow() - timedelta(days=91); db_session.flush()
    assert client.put(f"{path}/outcomes/{second}/check", headers=headers(other), json=observation()).status_code == 403
    assert client.get(path + "/outcomes", headers=headers(other)).json()["items"][0]["can_check"] is False


def test_hidden_review_editor_payload_is_not_replayed(client, db_session, case):
    owner, other, admin, _, path, data = case
    assert client.put(path + "/proposal/review", json=data, headers=headers(admin)).status_code == 200
    db_session.add(models.UserPreference(owner_id=other.id, target_id=admin.id, hidden=True)); db_session.flush()
    current = client.get(path + "/proposal", headers=headers(other)).json()
    assert current["saved_review"]["stale"] is True and current["saved_review"]["payload"] is None
    assert current["history"][0]["revision"] == 1


def test_deleted_editor_review_is_not_replayed_even_without_preferences(client, db_session, case):
    owner, _, admin, _, path, data = case
    assert client.put(path + "/proposal/review", json=data, headers=headers(admin)).status_code == 200
    db_session.delete(admin); db_session.flush()
    current = client.get(path + "/proposal", headers=headers(owner)).json()
    assert current["saved_review"]["stale"] is True and current["saved_review"]["payload"] is None
    assert current["history"][0]["revision"] == 1


def test_withdrawal_erases_followthrough_text_and_rechecks_resolution(client, db_session, case):
    from app.services.accounts import delete_account
    owner, other, admin, post, path, data = case
    assert client.put(path + "/proposal/review", json=data, headers=headers(admin)).status_code == 200
    assert client.post(path + "/outcomes", headers=headers(admin), json=outcome()).status_code == 200
    current = client.post(path + "/outcomes", headers=headers(owner), json=outcome()).json()["id"]
    for participant in (other, admin):
        assert client.put(f"{path}/outcomes/{current}/check", headers=headers(participant), json=observation()).status_code == 200
    assert client.patch(f"/posts/{post.id}/status", headers=headers(admin), json={"status": "RESOLVED"}).status_code == 200
    delete_account(db_session, other.id)
    db_session.refresh(post)
    assert post.issue_status == "RESOLVED"  # Another independent check still supports the result.
    delete_account(db_session, admin.id)
    db_session.refresh(post)
    assert post.issue_status == "PARTICIPATING"
    assert db_session.query(models.IssueOutcome).count() == 1
    assert db_session.query(models.IssueOutcomeCheck).count() == 0
    version = db_session.query(models.IssueReviewVersion).one()
    assert version.payload == {} and version.user_id is None
    assert client.get(path + "/proposal", headers=headers(owner)).json()["saved_review"]["payload"] is None


def test_bounded_checks_keep_own_record_and_resolution_considers_hidden_rows(client, db_session, case):
    owner, other, admin, post, path, _ = case
    result_id = client.post(path + "/outcomes", headers=headers(owner), json=outcome()).json()["id"]
    assert client.put(f"{path}/outcomes/{result_id}/check", headers=headers(other), json=observation("RECURRED")).status_code == 200
    residents = [models.User(region_id=owner.region_id) for _ in range(201)]
    db_session.add_all(residents); db_session.flush()
    db_session.add_all([models.IssueOutcomeCheck(outcome_id=result_id, user_id=u.id, **observation()) for u in residents]); db_session.flush()
    item = client.get(path + "/outcomes", headers=headers(other)).json()["items"][0]
    assert item["check_count"] == 202 and len(item["checks"]) == 201
    assert sum(c["mine"] for c in item["checks"]) == 1
    item = client.get(path + "/outcomes", headers=headers(admin)).json()["items"][0]
    assert len(item["checks"]) == 200 and not any(c["result"] == "RECURRED" for c in item["checks"])
    assert client.patch(f"/posts/{post.id}/status", headers=headers(admin), json={"status": "RESOLVED"}).status_code == 409
