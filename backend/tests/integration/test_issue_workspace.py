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


def test_submission_uses_author_information_without_selecting_other_opinions(client, scenario):
    owner, other, _, path = scenario
    client.put(path + "/brief", json=brief(), headers=headers(owner))
    client.put(path + "/contributions/ALTERNATIVE", json={"content": "다른 주민의 미검증 해결안"}, headers=headers(other))
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    assert "분리수거함 설치 검토" in draft["submission"]["body"]
    assert "다른 주민의 미검증 해결안" not in draft["submission"]["body"]
    assert not draft["submission"]["request_is_default"]
    payload = {"fingerprint": draft["fingerprint"], "title": draft["submission"]["title"],
               "body": draft["submission"]["body"] + "\n확인 부탁드립니다."}
    response = client.post(path + "/proposal/submission-text", json=payload, headers=headers(owner))
    assert response.status_code == 200
    assert response.json()["body"].endswith("확인 부탁드립니다.")
    assert response.json()["text"].encode("utf-8").decode("utf-8").startswith("제목: 공원")
    assert client.post(path + "/proposal/submission-text", json=payload).status_code == 401
    client.put(path + "/contributions/CONCERN", json={"content": "새 우려"}, headers=headers(other))
    assert client.post(path + "/proposal/submission-text", json=payload, headers=headers(owner)).status_code == 409


@pytest.mark.parametrize("field,value", [("title", " "), ("body", " "), ("title", "가"*201),
    ("body", "가"*20001), ("body", "<script>alert(1)</script>"), ("body", "안녕\x00"),
    ("fingerprint", "not-a-fingerprint")], ids=["blank-title", "blank-body", "long-title", "long-body", "html", "control", "fingerprint"])
def test_submission_validates_editor_input(client, scenario, field, value):
    owner, _, _, path = scenario
    client.put(path + "/brief", json=brief(), headers=headers(owner))
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    payload = {"title": "제목", "body": "내용", "fingerprint": draft["fingerprint"], field: value}
    assert client.post(path + "/proposal/submission-text", json=payload, headers=headers(owner)).status_code == 422


def test_submission_default_request_and_visibility_boundary(client, scenario, db_session):
    owner, other, post, path = scenario
    client.put(path + "/brief", json={**brief(), "desired_change": ""}, headers=headers(owner))
    draft = client.get(path + "/proposal", headers=headers(other)).json()
    assert draft["submission"]["request_is_default"]
    assert "현장 확인과 개선 가능 여부 검토" in draft["submission"]["body"]
    payload = {"fingerprint": draft["fingerprint"], "title": "제목", "body": "내용"}
    db_session.add(models.UserPreference(owner_id=other.id, target_id=owner.id, blocked=True)); db_session.flush()
    response = client.post(path + "/proposal/submission-text", json=payload, headers=headers(other))
    assert response.status_code == 403
    assert db_session.query(models.IssueReviewVersion).filter_by(post_id=post.id).count() == 0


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


@pytest.mark.parametrize("with_image", [False, True])
def test_issue_creation_saves_brief_atomically_and_allows_optional_fields(client, user_factory, db_session, tmp_path, monkeypatch, with_image):
    import io, json
    from PIL import Image
    from zoneinfo import ZoneInfo
    user = user_factory()
    monkeypatch.chdir(tmp_path)
    payload = {"title": "통합 작성", "content": "문제 상황", "post_type": "ISSUE",
               "issue_brief": {"location": " 공원 ", "observed_on": datetime.now(ZoneInfo("Asia/Seoul")).date().isoformat()}}
    if with_image:
        image = io.BytesIO(); Image.new("RGB", (2, 2)).save(image, "PNG")
        response = client.post("/posts/with-image", headers=headers(user),
            data={**payload, "issue_brief": json.dumps(payload["issue_brief"])}, files={"file": ("test.png", image.getvalue(), "image/png")})
    else:
        response = client.post("/posts", headers=headers(user), json=payload)
    assert response.status_code == 200, response.text
    saved = db_session.get(models.IssueBrief, response.json()["id"])
    assert (saved.location, saved.affected, saved.desired_change, saved.revision) == ("공원", "", "", 1)
    assert bool(response.json()["image_url"]) is with_image


@pytest.mark.parametrize("with_image", [False, True])
def test_future_date_returns_safe_field_error_without_creating_post(client, user_factory, db_session, with_image):
    import json
    user = user_factory()
    payload = {"title": "미래 날짜 거부", "content": "불편", "post_type": "ISSUE",
               "issue_brief": {"location": "개인정보가 될 수 있는 원문", "observed_on": "2999-01-01"}}
    if with_image:
        response = client.post("/posts/with-image", headers=headers(user),
            data={**payload, "issue_brief": json.dumps(payload["issue_brief"])}, files={"file": ("test.png", b"unparsed", "image/png")})
    else:
        response = client.post("/posts", headers=headers(user), json=payload)
    assert response.status_code == 422
    detail = response.json()["detail"][0]
    assert detail["type"] == "issue_future_date" and detail["loc"][-1] == "observed_on"
    assert "개인정보가 될 수 있는 원문" not in response.text
    assert db_session.query(models.Post).filter_by(title="미래 날짜 거부").count() == 0


def test_new_issue_can_start_from_prose_and_existing_issue_can_be_completed(client, scenario, db_session):
    owner, _, _, path = scenario
    response = client.post("/posts", headers=headers(owner), json={"title": "새 문제", "content": "상황", "post_type": "ISSUE"})
    assert response.status_code == 200
    assert db_session.get(models.IssueBrief, response.json()["id"]) is None
    saved = client.put(path + "/brief", headers=headers(owner), json={"location": "공원", "observed_on": "2026-01-01", "revision": 0})
    assert saved.status_code == 200 and saved.json()["desired_change"] == ""


@pytest.mark.parametrize("post_type,notice,brief", [
    ("ISSUE", False, {"location": "공원"}),
    ("ISSUE", False, {"location": " ", "observed_on": "2026-01-01"}),
    ("GENERAL", False, {"location": "공원", "observed_on": "2026-01-01"}),
    ("ISSUE", True, {"location": "공원", "observed_on": "2026-01-01"}),
])
def test_optional_brief_still_rejects_incomplete_or_wrong_category(client, user_factory, db_session, post_type, notice, brief):
    owner = user_factory()
    result = client.post("/posts", headers=headers(owner), json={"title": "문제 정보 검증", "content": "검증", "post_type": post_type, "is_notice": notice, "issue_brief": brief})
    assert result.status_code == 422
    assert db_session.query(models.Post).filter_by(title="문제 정보 검증").count() == 0


def test_issue_with_image_can_start_without_structured_brief(client, user_factory, db_session, tmp_path, monkeypatch):
    import io
    from PIL import Image
    monkeypatch.chdir(tmp_path)
    image = io.BytesIO(); Image.new("RGB", (2, 2)).save(image, "PNG")
    result = client.post("/posts/with-image", headers=headers(user_factory()), data={"title": "정책 제안", "content": "제도 개선", "post_type": "ISSUE"}, files={"file": ("test.png", image.getvalue(), "image/png")})
    assert result.status_code == 200 and result.json()["image_url"]
    assert db_session.get(models.IssueBrief, result.json()["id"]) is None


def test_brief_update_future_date_is_identified(client, scenario):
    owner, _, _, path = scenario
    response = client.put(path + "/brief", headers=headers(owner), json=brief() | {"observed_on": "2999-01-01"})
    assert response.status_code == 422 and response.json()["detail"][0]["type"] == "issue_future_date"


def proposal_fixture(client, scenario):
    owner, other, post, path = scenario
    client.put(path + "/brief", json=brief(), headers=headers(owner))
    refs = {}
    for kind, content in (("EXPERIENCE", "주말에 쓰레기를 보았습니다."), ("EVIDENCE", "수거 안내문을 확인했습니다."),
                          ("CONCERN", "악취에 대한 검토가 필요합니다."), ("ALTERNATIVE", "수거 시간을 조정합시다.")):
        response = client.put(path + f"/contributions/{kind}", json={"content": content, "observed_on": "2026-01-01"}, headers=headers(other))
        assert response.status_code == 200
        refs[kind] = f"opinion:{response.json()['id']}"
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    return owner, other, post, path, refs, draft


def test_structured_proposal_keeps_alternatives_separate_and_does_not_infer_consensus(client, scenario):
    owner, _, post, path, refs, draft = proposal_fixture(client, scenario)
    document = draft["document"]
    assert [c["ref"] for c in document["candidates"]] == [f"brief:{post.id}", refs["ALTERNATIVE"]]
    assert document["checks"] == [] and document["participant_count"] == 1
    assert "내용의 정확성이나 합의가 확인된 것은 아닙니다" in draft["text"]
    assert "아직 연결하지 않음" in draft["text"]
    assert client.get(path + "/proposal", headers=headers(owner)).json()["fingerprint"] == draft["fingerprint"]


def test_export_validates_links_and_keeps_unlinked_concerns(client, scenario):
    owner, _, post, path, refs, draft = proposal_fixture(client, scenario)
    response = client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"],
        "reviews": [{"candidate_ref": f"brief:{post.id}", "support_refs": [refs["EXPERIENCE"], refs["EVIDENCE"]],
                     "question": "수거 주기를 확인했나요?"}]})
    assert response.status_code == 200
    text = response.json()["text"]
    assert "수거 주기를 확인했나요?" in text and "악취에 대한 검토가 필요합니다." in text
    assert "검토할 우려: 아직 연결하지 않음" in text
    assert "근거·우려 연결은 검토자의 판단" in text


@pytest.mark.parametrize("invalid", ["unknown", "wrong_kind", "duplicate_source", "duplicate_candidate", "unknown_candidate", "html"])
def test_export_rejects_invalid_associations(client, scenario, invalid):
    owner, _, post, path, refs, draft = proposal_fixture(client, scenario)
    review = {"candidate_ref": f"brief:{post.id}", "support_refs": [refs["EXPERIENCE"]]}
    if invalid == "unknown": review["support_refs"] = ["opinion:99999999"]
    elif invalid == "wrong_kind": review["support_refs"] = [refs["CONCERN"]]
    elif invalid == "duplicate_source": review["support_refs"] *= 2
    elif invalid == "unknown_candidate": review["candidate_ref"] = refs["EVIDENCE"]
    elif invalid == "html": review["question"] = "<script>alert(1)</script>"
    reviews = [review, review] if invalid == "duplicate_candidate" else [review]
    assert client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"], "reviews": reviews}).status_code == 422


@pytest.mark.parametrize("change", ["opinion_edit", "opinion_delete", "brief", "post", "hidden"])
def test_export_rejects_stale_sources_or_visibility(client, scenario, db_session, change):
    owner, other, post, path, refs, draft = proposal_fixture(client, scenario)
    if change == "opinion_edit":
        client.put(path + "/contributions/CONCERN", headers=headers(other), json={"content": "수정한 우려"})
    elif change == "opinion_delete":
        client.delete(path + "/contributions/" + refs["CONCERN"].split(":")[1], headers=headers(other))
    elif change == "brief":
        client.put(path + "/brief", headers=headers(owner), json=brief() | {"revision": 1, "desired_change": "다른 요청"})
    elif change == "post":
        post.content = "변경된 문제 설명"; db_session.flush()
    else:
        db_session.add(models.UserPreference(owner_id=owner.id, target_id=other.id, hidden=True)); db_session.flush()
    response = client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"]})
    assert response.status_code == 409 and "초안을 다시" in response.json()["detail"]


def test_empty_proposal_states_unknowns_without_inventing_solutions(client, scenario):
    owner, _, _, path = scenario
    client.put(path + "/brief", headers=headers(owner), json=brief() | {"desired_change": "", "affected": ""})
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    assert len(draft["document"]["checks"]) == 5
    assert draft["document"]["candidates"] == [] and draft["source_count"] == 0
    assert "반대가 없다는 뜻은 아니므로" in draft["text"]
    assert client.post(path + "/proposal/export", json={"fingerprint": draft["fingerprint"]}).status_code == 401


@pytest.mark.parametrize("resident,administration,direction", [
    ("", "", "실행 방향 미정"), ("주변 정리 활동", "", "주민 활동 검토"),
    ("", "관리 방안 검토 요청", "행정 요청 검토"), ("주변 정리 활동", "관리 방안 검토 요청", "주민 활동·행정 요청 병행 검토")])
def test_proposal_separates_action_plans_without_claiming_execution(client, scenario, resident, administration, direction):
    owner, _, post, path, _, draft = proposal_fixture(client, scenario)
    response = client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"],
        "reviews": [{"candidate_ref": f"brief:{post.id}", "resident_action": resident, "administration_request": administration}]})
    assert response.status_code == 200
    text = response.json()["text"]
    assert f"실행 방향: {direction}" in text
    assert "주민이 할 일 (계획): " + (resident or "미정") in text
    assert "행정기관에 요청할 일 (미제출 초안): " + (administration or "미정") in text


def linked_volunteer(db_session, owner, post):
    activity = models.Volunteer(title="공원 정리", content="함께 정리합니다.", location="공원", capacity=5,
        start_date=datetime(2026, 11, 1), end_date=datetime(2026, 11, 2), user_id=owner.id, region_id=owner.region_id, issue_id=post.id)
    db_session.add(activity); db_session.flush()
    return activity


@pytest.mark.parametrize("mode", ["valid", "other_issue", "missing_action", "deleted", "relinked"])
def test_proposal_volunteer_reference_stays_with_the_issue(client, scenario, db_session, mode):
    owner, _, post, path, _, _ = proposal_fixture(client, scenario)
    activity = linked_volunteer(db_session, owner, post)
    if mode == "other_issue":
        activity.issue_id = post.id + 1000; db_session.flush()
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    activity_id = activity.id
    if mode == "deleted": db_session.delete(activity); db_session.flush()
    elif mode == "relinked": activity.issue_id = post.id + 1000; db_session.flush()
    response = client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"],
        "reviews": [{"candidate_ref": f"brief:{post.id}", "resident_action": "" if mode == "missing_action" else "정리 활동 모집", "volunteer_id": activity_id}]})
    if mode in ("valid", "missing_action"):
        assert response.status_code == 200
        assert f"관련 봉사: #{activity_id} 공원 정리" in response.json()["text"]
        assert "참여 신청·모집 생성이 아닙니다" in response.json()["text"]
        assert db_session.query(models.VolunteerApplication).filter_by(volunteer_id=activity_id).count() == 0
    else:
        assert response.status_code == (409 if mode in ("deleted", "relinked") else 422)


@pytest.mark.parametrize("field", ["resident_action", "administration_request"])
@pytest.mark.parametrize("value", ["<script>bad</script>", "가" * 1001])
def test_action_plan_rejects_html_and_excessive_length(client, scenario, field, value):
    owner, _, post, path, _, draft = proposal_fixture(client, scenario)
    response = client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"],
        "reviews": [{"candidate_ref": f"brief:{post.id}", field: value}]})
    assert response.status_code == 422


@pytest.mark.parametrize("activity_type,amount,expected", [("COMMUNITY", 50, 0), ("OFFICIAL", 0, 0), ("OFFICIAL", 50, 50)])
def test_activity_reward_only_follows_approved_certification(client, scenario, db_session, user_factory, activity_type, amount, expected):
    owner, other, post, path, _, _ = proposal_fixture(client, scenario)
    admin = user_factory(is_admin=True)
    activity = linked_volunteer(db_session, owner, post)
    activity.activity_type, activity.reward_point = activity_type, amount
    cert = models.VolunteerCertification(volunteer_id=activity.id, user_id=other.id, content="활동 기록", status="PENDING")
    db_session.add(cert); db_session.flush()
    before = other.total_point
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    assert draft["document"]["activities"][0]["reward_points"] == expected
    exported = client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"],
        "reviews": [{"candidate_ref": f"brief:{post.id}", "resident_action": "정리 활동", "volunteer_id": activity.id}]})
    assert exported.status_code == 200 and other.total_point == before
    approve = f"/volunteers/certifications/{cert.id}/approve"
    assert client.post(approve, headers=headers(other)).status_code == 403
    response = client.post(approve, headers=headers(admin))
    assert response.status_code == 200 and response.json()["awarded_points"] == expected
    assert other.total_point == before + expected
    assert client.post(approve, headers=headers(admin)).status_code == 400
    rows = db_session.query(models.PointHistory).filter_by(user_id=other.id).all()
    assert len(rows) == (1 if expected else 0)
    if expected:
        assert f"활동 #{activity.id}" in rows[0].description and f"인증 #{cert.id}" in rows[0].description
    else:
        assert "지급 대상이 아닌" in response.json()["message"]


def test_reward_change_requires_new_review_and_invalid_reward_cannot_be_approved(client, scenario, db_session, user_factory):
    owner, other, post, path, _, _ = proposal_fixture(client, scenario)
    activity = linked_volunteer(db_session, owner, post)
    activity.activity_type, activity.reward_point = "OFFICIAL", 50
    db_session.flush()
    draft = client.get(path + "/proposal", headers=headers(owner)).json()
    activity.reward_point = 60; db_session.flush()
    assert client.post(path + "/proposal/export", headers=headers(owner), json={"fingerprint": draft["fingerprint"]}).status_code == 409
    activity.reward_point = -1
    cert = models.VolunteerCertification(volunteer_id=activity.id, user_id=other.id, content="활동 기록", status="PENDING")
    db_session.add(cert); db_session.flush()
    admin = user_factory(is_admin=True)
    before = other.total_point
    assert client.get(path + "/proposal", headers=headers(owner)).status_code == 409
    assert client.post(f"/volunteers/certifications/{cert.id}/approve", headers=headers(admin)).status_code == 400
    db_session.refresh(cert); db_session.refresh(other)
    assert cert.status == "PENDING" and other.total_point == before
