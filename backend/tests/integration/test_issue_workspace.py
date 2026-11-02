from datetime import datetime, timedelta
import pytest
from app import models
from app.security import create_access_token


def headers(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id), "sv": user.session_version})}


@pytest.fixture
def scenario(db_session, user_factory):
    owner = user_factory(email="issue-owner@example.test")
    other = user_factory(email="issue-other@example.test")
    post = models.Post(title="공원 입구 쓰레기", content="통행에 불편이 있습니다.", user_id=owner.id,
                       region_id=owner.region_id, post_type="ISSUE", issue_status="REVIEW", is_notice=False)
    db_session.add(post)
    db_session.flush()
    return owner, other, post, f"/posts/{post.id}/workspace"


def brief():
    return {"location": "기흥구 공원 입구", "observed_on": "2026-01-01", "affected": "산책하는 주민",
            "desired_change": "분리수거함 설치 검토", "revision": 0}


def test_brief_requires_owner_and_detects_stale_revision(client, scenario):
    owner, other, _, path = scenario
    assert client.put(path + "/brief", json=brief(), headers=headers(other)).status_code == 403
    assert client.put(path + "/brief", json=brief(), headers=headers(owner)).json()["revision"] == 1
    assert client.put(path + "/brief", json=brief(), headers=headers(owner)).status_code == 409
    updated = brief() | {"revision": 1, "desired_change": "수거 일정 조정 검토"}
    assert client.put(path + "/brief", json=updated, headers=headers(owner)).json()["revision"] == 2


@pytest.mark.parametrize("field,value", [("location", "   "), ("affected", "<script>"), ("desired_change", "&lt;b&gt;"), ("observed_on", "2999-01-01")])
def test_brief_rejects_invalid_input(client, scenario, field, value):
    owner, _, _, path = scenario
    assert client.put(path + "/brief", json=brief() | {field: value}, headers=headers(owner)).status_code == 422


def test_repeated_opinion_updates_without_inflating_accounts_or_points(client, scenario, db_session):
    owner, other, _, path = scenario
    for text in ("쓰레기를 보았습니다.", "오전마다 쓰레기가 쌓였습니다."):
        assert client.put(path + "/contributions/EXPERIENCE", json={"content": text, "observed_on": "2026-01-01"}, headers=headers(other)).status_code == 200
    client.put(path + "/contributions/CONCERN", json={"content": "수거함 관리도 필요합니다."}, headers=headers(other))
    result = client.get(path, headers=headers(owner)).json()
    assert (result["participant_count"], result["total"], result["counts"]["EXPERIENCE"]) == (1, 2, 1)
    assert all("user_id" not in row for row in result["items"])
    assert other.total_point == 0


@pytest.mark.parametrize("reason", ["different_region", "expired", "unverified", "blocked"])
def test_contribution_enforces_region_identity_and_block(client, scenario, db_session, reason):
    owner, other, _, path = scenario
    if reason == "different_region":
        region = models.Region(name="테스트 다른 구")
        db_session.add(region); db_session.flush()
        other.region_id = other.residence_region_id = region.id
    elif reason == "expired":
        other.residence_verified_at = datetime.utcnow() - timedelta(days=91)
    elif reason == "unverified":
        other.phone_verified_at = None
    else:
        db_session.add(models.UserPreference(owner_id=owner.id, target_id=other.id, blocked=True))
    db_session.flush()
    response = client.put(path + "/contributions/CONCERN", json={"content": "우려 사항"}, headers=headers(other))
    assert response.status_code == 403


def test_experience_requires_observation_date(client, scenario):
    owner, _, _, path = scenario
    assert client.put(path + "/contributions/EXPERIENCE", json={"content": "경험"}, headers=headers(owner)).status_code == 422
    assert client.put(path + "/contributions/EVIDENCE", json={"content": "근거", "observed_on": "2999-01-01"}, headers=headers(owner)).status_code == 422


def test_withdrawal_owner_only_and_allowed_after_expiry(client, scenario, db_session):
    owner, other, _, path = scenario
    row = client.put(path + "/contributions/CONCERN", json={"content": "우려"}, headers=headers(other)).json()
    assert client.delete(path + f"/contributions/{row['id']}", headers=headers(owner)).status_code == 403
    other.residence_verified_at = datetime.utcnow() - timedelta(days=91); db_session.flush()
    assert client.delete(path + f"/contributions/{row['id']}", headers=headers(other)).status_code == 200
    assert client.get(path, headers=headers(owner)).json()["total"] == 0


def test_proposal_is_traceable_and_preserves_concerns_without_identity_data(client, scenario, db_session):
    owner, other, post, path = scenario
    assert client.get(path + "/proposal", headers=headers(owner)).status_code == 409
    client.put(path + "/brief", json=brief(), headers=headers(owner))
    row = client.put(path + "/contributions/CONCERN", json={"content": "수거함 악취도 고려해야 합니다."}, headers=headers(other)).json()
    text = client.get(path + "/proposal", headers=headers(owner)).json()["text"]
    assert f"의견 #{row['id']}" in text and "수거함 악취도 고려" in text
    assert "지역 전체의 대표성·찬성률을 의미하지 않습니다" in text
    assert "공식 접수·검토·답변을 의미하지 않습니다" in text
    assert owner.email not in text and other.email not in text and other.nickname not in text
    db_session.add(models.UserPreference(owner_id=owner.id, target_id=other.id, hidden=True)); db_session.flush()
    filtered = client.get(path + "/proposal", headers=headers(owner)).json()
    assert filtered["source_count"] == 0 and "수거함 악취도 고려" not in filtered["text"]


def test_workspace_rejects_general_posts_and_requires_login(client, scenario, db_session):
    owner, _, post, path = scenario
    assert client.get(path).status_code == 401
    post.post_type = "GENERAL"; db_session.flush()
    assert client.get(path, headers=headers(owner)).status_code == 404


def test_post_delete_cascades_new_records(client, scenario, db_session):
    owner, _, post, path = scenario
    client.put(path + "/brief", json=brief(), headers=headers(owner))
    client.put(path + "/contributions/CONCERN", json={"content": "우려"}, headers=headers(owner))
    db_session.delete(post); db_session.flush()
    assert db_session.query(models.IssueBrief).filter_by(post_id=post.id).count() == 0
    assert db_session.query(models.IssueContribution).filter_by(post_id=post.id).count() == 0


def test_pagination_counts_all_visible_accounts(client, scenario, db_session):
    owner, _, post, path = scenario
    # DB fixtures deliberately exceed the UI page size; API rejects arbitrary kinds.
    for i in range(21):
        user = models.User(email=f"page-{i}@example.test", region_id=post.region_id)
        db_session.add(user); db_session.flush()
        db_session.add(models.IssueContribution(post_id=post.id, user_id=user.id, kind="CONCERN", content="의견"))
    db_session.flush()
    first = client.get(path, headers=headers(owner)).json()
    second = client.get(path + "?page=2", headers=headers(owner)).json()
    assert (first["total"], first["participant_count"], len(first["items"]), len(second["items"])) == (21, 21, 20, 1)
