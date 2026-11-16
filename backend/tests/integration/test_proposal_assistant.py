import json
from pathlib import Path
from datetime import date
from unittest.mock import MagicMock

import pytest
import requests
from app import models
from app.security import create_access_token
from app.services import proposal_assistant as assistant

OMISSIONS = json.loads((Path(__file__).parents[1] / "fixtures/proposal_omissions.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("sample", OMISSIONS, ids=lambda row: row["id"])
def test_missing_information_contract_preserves_source(monkeypatch, sample):
    result_plan = assistant.ModelPlan(destination=sample["kind"], **{field: sample["quotes"].get(field) for field in assistant.QUESTIONS})
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=result_plan))
    source = facts() | {"title": sample["title"], "problem": sample["problem"], "location": "", "observed_on": ""}
    result = assistant.generate(source, [], False, ("synthetic", "gemini-test"))
    assert (result["question"]["field"] if result["question"] else None) == sample["question"]
    assert result["destination"]["kind"] == sample["kind"]
    draft = assistant.generate(source, [], True, ("synthetic", "gemini-test"))["draft"]
    assert sample["problem"] in draft["body"] and draft["title"] == sample["title"]


def test_missing_situation_answer_and_skip_keep_original_and_stop_reasking(monkeypatch):
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=plan(situation=None)))
    source = facts() | {"problem": "공원입니다."}
    assert assistant.generate(source, [], False, ("key", "gemini-test"))["question"]["field"] == "situation"
    result = assistant.generate(source, [assistant.Answer(field="situation", answer="길이 막혀 불편했습니다.")], False, ("key", "gemini-test"))
    assert result["question"] is None
    assert "공원입니다." in result["draft"]["body"] and "길이 막혀 불편했습니다." in result["draft"]["body"]
    skipped = assistant.generate(source, [], False, ("key", "gemini-test"), skipped_fields=["situation"])
    assert skipped["question"] is None and "구체적인 불편 내용: 확인 필요" in skipped["draft"]["body"]


def test_situation_is_not_invented_in_basic_fallback():
    source = facts() | {"problem": "공원입니다."}
    assert assistant.generate(source, [], False)["question"]["field"] == "situation"


def test_four_answers_contract_accepts_situation(client, case):
    owner, _, _, path, auth = case
    first = client.post(path + "/assistant", headers=auth(owner), json={}).json()
    answers = [{"field": field, "answer": "직접 확인하지 못했습니다"} for field in assistant.QUESTIONS]
    response = client.post(path + "/assistant", headers=auth(owner), json={"fingerprint": first["fingerprint"], "answers": answers})
    assert response.status_code == 200 and response.json()["question"] is None


@pytest.fixture
def case(client, db_session, user_factory, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("PROPOSAL_AI_MODEL", raising=False)
    owner = user_factory(email="assistant-owner@example.test")
    other = user_factory(email="assistant-other@example.test")
    post = models.Post(title="공원 입구 정비", content="통행에 불편이 있습니다.", user_id=owner.id,
                       region_id=owner.region_id, post_type="ISSUE", is_notice=False)
    db_session.add(post); db_session.flush()
    path = f"/posts/{post.id}/workspace/proposal"
    auth = lambda user: {"Authorization": "Bearer " + create_access_token({"sub": str(user.id), "sv": user.session_version})}
    return owner, other, post, path, auth


def test_basic_helper_asks_once_and_can_skip_without_brief(client, case):
    owner, _, _, path, auth = case
    data = client.post(path + "/assistant", headers=auth(owner), json={}).json()
    assert data["mode"] == "basic" and data["question"]["field"] == "location"
    answers = [{"field": "location", "answer": "공원 입구"}]
    data = client.post(path + "/assistant", headers=auth(owner), json={"fingerprint": data["fingerprint"], "answers": answers}).json()
    assert data["question"]["field"] == "observed_on"
    data = client.post(path + "/assistant", headers=auth(owner), json={"fingerprint": data["fingerprint"], "answers": answers, "draft_now": True}).json()
    assert data["question"] is None and "확인 필요" in data["draft"]["body"]
    result = client.post(path + "/submission-text", headers=auth(owner), json={"source_mode": "assistant", "fingerprint": data["fingerprint"], **{k: data["draft"][k] for k in ("title", "body")}})
    assert result.status_code == 200 and "공원 입구" in result.json()["text"]


def test_complete_brief_requires_no_selections_and_ignores_other_residents(client, case, db_session):
    owner, other, post, path, auth = case
    db_session.add(models.IssueBrief(post_id=post.id, location="공원", observed_on=date(2026, 1, 1),
                                    desired_change="청소 요청", affected="보행자", revision=1))
    db_session.add(models.IssueContribution(post_id=post.id, user_id=other.id, kind="ALTERNATIVE", content="다른 주민의 비공개 개인정보"))
    db_session.flush()
    assert client.post(path + "/assistant", headers=auth(owner), json={"use_ai": True}).status_code == 503
    result = client.post(path + "/assistant", headers=auth(owner), json={"use_ai": False}).json()
    assert result["question"] is None and result["mode"] == "basic"
    assert "청소 요청" in result["draft"]["body"] and "다른 주민" not in result["draft"]["body"]


def test_assistant_permissions_and_stale_source(client, case, db_session):
    owner, other, post, path, auth = case
    assert client.post(path + "/assistant", json={}).status_code == 401
    assert client.post(path + "/assistant", headers=auth(other), json={}).status_code == 403
    data = client.post(path + "/assistant", headers=auth(owner), json={"draft_now": True}).json()
    export = {"fingerprint": data["fingerprint"], "source_mode": "assistant", "title": "제목", "body": "내용"}
    assert client.post(path + "/submission-text", headers=auth(other), json=export).status_code == 403
    post.content = "변경한 원문"; db_session.flush()
    assert client.post(path + "/assistant", headers=auth(owner), json={"fingerprint": data["fingerprint"]}).status_code == 409
    assert client.post(path + "/submission-text", headers=auth(owner), json=export).status_code == 409


@pytest.mark.parametrize("answers", [
    [{"field": "location", "answer": " "}], [{"field": "location", "answer": "<script>"}],
    [{"field": "email", "answer": "email"}], [{"field": "request", "answer": "a" * 2001}],
    [{"field": "location", "answer": "공원"}] * 2,
])
def test_answers_validate_boundaries(client, case, answers):
    owner, _, _, path, auth = case
    assert client.post(path + "/assistant", headers=auth(owner), json={"fingerprint": "a" * 64, "answers": answers}).status_code == 422


def test_answers_require_fingerprint(client, case):
    owner, _, _, path, auth = case
    assert client.post(path + "/assistant", headers=auth(owner), json={"answers": [{"field": "location", "answer": "공원"}]}).status_code == 422


def test_skip_only_current_question_then_answer_remaining_field(client, case):
    owner, _, _, path, auth = case
    first = client.post(path + '/assistant', headers=auth(owner), json={}).json()
    body = {'fingerprint': first['fingerprint'], 'skipped_fields': ['location']}
    second = client.post(path + '/assistant', headers=auth(owner), json=body).json()
    assert second['question']['field'] == 'observed_on' and second['draft'] is None
    third = client.post(path + '/assistant', headers=auth(owner), json={**body, 'answers': [{'field':'observed_on','answer':'11월 초'}]}).json()
    assert third['question'] is None and '발생 장소: 확인 필요' in third['draft']['body']
    assert '11월 초' in third['draft']['body']


@pytest.mark.parametrize('fields,answers', [(['location','location'], []), (['email'], []), (['location'], [{'field':'location','answer':'공원'}])])
def test_skip_boundaries(client, case, fields, answers):
    owner, _, _, path, auth = case
    assert client.post(path + '/assistant', headers=auth(owner), json={'fingerprint':'a'*64,'skipped_fields':fields,'answers':answers}).status_code == 422
    assert client.post(path + '/assistant', headers=auth(owner), json={'skipped_fields':['location']}).status_code == 422


def test_ai_requires_opt_in_and_respects_budget(client, case, monkeypatch):
    owner, _, _, path, auth = case
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-key")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "gemini-test")
    call = MagicMock(return_value=plan(destination="proposal"))
    monkeypatch.setattr(assistant, "ask_gemini", call)
    assert client.post(path + "/assistant", headers=auth(owner), json={}).json()["mode"] == "basic"
    call.assert_not_called()
    for _ in range(12):
        data = client.post(path + "/assistant", headers=auth(owner), json={"use_ai": True}).json()
        assert data["mode"] == "ai" and data["destination"]["url"] == assistant.DESTINATIONS["proposal"]["url"]
    assert client.post(path + "/assistant", headers=auth(owner), json={"use_ai": True}).status_code == 429
    assert call.call_count == 12


def test_original_changes_during_generation_are_rejected(client, case, db_session, monkeypatch):
    owner, _, post, path, auth = case
    original = assistant.generate
    def change(*args, **kwargs):
        post.content = "변경됨"; db_session.flush()
        return original(*args, **kwargs)
    monkeypatch.setattr(assistant, "generate", change)
    assert client.post(path + "/assistant", headers=auth(owner), json={}).status_code == 409


def test_session_revoked_during_generation_is_rejected(client, case, db_session, monkeypatch):
    owner, _, _, path, auth = case
    original = assistant.generate
    def revoke(*args, **kwargs):
        owner.session_version += 1; db_session.flush()
        return original(*args, **kwargs)
    monkeypatch.setattr(assistant, "generate", revoke)
    assert client.post(path + "/assistant", headers=auth(owner), json={}).status_code == 401


def test_all_four_answers_finish_without_further_questions():
    source = facts() | {"location": "", "observed_on": ""}
    answers = [assistant.Answer(field=field, answer="확인 필요") for field in assistant.QUESTIONS]
    data = assistant.generate(source, answers, False)
    assert data["question"] is None and data["draft"] is not None


def facts():
    return {"title": "제목", "problem": "공원 통행 불편", "location": "공원", "observed_on": "2026-01-01", "request": "", "affected": "", "success_criterion": ""}


def plan(**values):
    return assistant.ModelPlan(**({"destination": "complaint", "location": None, "situation": "공원 통행 불편", "observed_on": None, "request": None} | values))


def test_reuses_labelled_facts_and_defaults_complaint_request():
    source = facts() | {"location": "", "observed_on": "", "problem": "보행 불편\n장소: 공원 입구\n확인 날짜: 2026-11-09"}
    data = assistant.generate(source, [], False)
    assert data["question"] is None and data["draft"]["request_is_default"]
    assert "공원 입구" in data["draft"]["body"] and "2026-11-09" in data["draft"]["body"]
    source["problem"] += "\n요청 사항: 파손 보도 보수"
    data = assistant.generate(source, [], False)
    assert not data["draft"]["request_is_default"] and "파손 보도 보수" in data["draft"]["body"]
    source["problem"] = "장소:\n확인 날짜: 2026-11-09"
    assert assistant.generate(source, [], False)["question"]["field"] == "location"


def test_policy_uses_official_sections_without_incident_questions():
    source = facts() | {"title": "행정 절차 개선", "location": "", "observed_on": "", "request": "한 번의 신청으로 처리", "success_criterion": "중복 신청 감소"}
    data = assistant.generate(source, [], False)
    assert data["question"] is None and data["destination"]["kind"] == "proposal"
    body = data["draft"]["body"]
    labels = ["제안제목", "제안종류", "개요", "현황 및 문제점", "개선방안", "기대효과", "조치사항"]
    positions = [body.index(label + "\n") for label in labels]
    assert positions == sorted(positions)
    assert "담당기관 검토 필요" in body and "예상 효과·확인 기준: 중복 신청 감소" in body
    assert "2023.7.31" in data["destination"]["form"]["version"]
    assert "실시" not in body and not data["draft"]["request_is_default"]
    source["request"] = ""
    assert assistant.generate(source, [], False)["question"]["field"] == "request"
    assert "구체적인 개선방안 확인 필요" in assistant.generate(source, [], True)["draft"]["body"]


def test_explicit_kind_and_input_validation(client, case):
    owner, _, _, path, auth = case
    data = client.post(path + "/assistant", headers=auth(owner), json={"kind": "proposal", "draft_now": True}).json()
    assert data["destination"]["kind"] == "proposal" and "개요\n" in data["draft"]["body"]
    assert client.post(path + "/assistant", headers=auth(owner), json={"kind": "https://untrusted.example"}).status_code == 422


def test_ai_structured_proposal_and_explicit_kind(monkeypatch):
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=plan(destination="proposal")))
    data = assistant.generate(facts() | {"request": "접수 일원화", "location": ""}, [], False, ("key", "gemini-test"))
    assert data["question"] is None and "개선방안\n접수 일원화" in data["draft"]["body"]
    assert "예상 효과와 확인 기준은 미확인" in data["draft"]["body"]
    complaint = assistant.generate(facts(), [], True, ("key", "gemini-test"), "complaint")
    assert complaint["destination"]["kind"] == "complaint" and "발생 장소:" in complaint["draft"]["body"]
    with pytest.raises(ValueError):
        plan(location="<script>alert(1)</script>")


def test_official_form_is_unchanged_source_file():
    import hashlib
    from pathlib import Path
    form = Path(__file__).resolve().parents[3] / "frontend/public/forms/yongin-citizen-proposal-20230731.hwp"
    assert hashlib.sha256(form.read_bytes()).hexdigest() == "7b44060443a0fd08d8569bc9889f7a738f036cf3a5e98936189101509fa5e7ed"


def test_redacts_common_identifiers_and_never_reasks_known_answer(monkeypatch):
    call = MagicMock(return_value=plan())
    monkeypatch.setattr(assistant, "ask_gemini", call)
    source = facts() | {"problem": "공원 통행 불편 a@example.test 010-1234-5678 900101-1234567"}
    result = assistant.generate(source, [assistant.Answer(field="request", answer="모르겠습니다")], False, ("key", "gemini-test"))
    assert result["question"] is None
    sent = json.dumps(call.call_args.args[0])
    assert all(secret not in sent for secret in ("a@example.test", "010-1234-5678", "900101-1234567"))


@pytest.mark.parametrize("error", [requests.Timeout(), ValueError("private provider text"), ValueError("Incomplete provider response")])
def test_ai_failure_does_not_replace_context_with_basic_questions(monkeypatch, caplog, error):
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(side_effect=error))
    with pytest.raises(assistant.gemini_transport.Unavailable, match="입력한 내용은 유지"):
        assistant.generate(facts(), [assistant.Answer(field="request", answer="청소 요청")], True, ("key", "gemini-test"))
    assert "private provider text" not in caplog.text


@pytest.mark.parametrize("invalid", ["html", "url", "truncated", "oversize", "redirect", "malformed", "invalid_parts", "extra_prose", "empty_quote"])
def test_provider_payload_validation_and_bounded_transport(monkeypatch, caplog, invalid):
    draft = plan().model_dump()
    if invalid == "html": draft["location"] = "<script>alert(1)</script>"
    if invalid == "url": draft["destination"] = "https://untrusted.example"
    if invalid == "extra_prose": draft["body"] = "보행자 통행이 잦아 안전사고가 발생했습니다."
    if invalid == "empty_quote": draft["location"] = ""
    response = MagicMock(); response.__enter__.return_value = response
    response.status_code = 302 if invalid == "redirect" else 200
    raw = json.dumps({"candidates": [{"finishReason": "MAX_TOKENS" if invalid == "truncated" else "STOP", "content": {"parts": [{"text": json.dumps(draft)}]}}]}).encode()
    if invalid == "oversize": raw = b"x" * 150001
    if invalid == "malformed": raw = b"not-json"
    if invalid == "invalid_parts": raw = b'{"candidates":[{"finishReason":"STOP","content":{"parts":["invalid"]}}]}'
    response.iter_content.return_value = [raw]
    post = MagicMock(return_value=response); monkeypatch.setattr(assistant.requests, "post", post)
    with pytest.raises(ValueError): assistant.ask_gemini(facts(), True, ("synthetic", "gemini-test"))
    assert post.call_args.kwargs["timeout"] == (3, 10) and post.call_args.kwargs["allow_redirects"] is False
    assert "synthetic" not in caplog.text


def test_signed_context_keeps_source_information_across_followups(client, case, monkeypatch, db_session):
    owner, _, post, path, auth = case
    post.content = "11월 16일 수지구청 정문 앞에 다녀왔습니다."
    db_session.flush()
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-key")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "gemini-test")
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(side_effect=[
        plan(location="수지구청 정문 앞", observed_on="11월 16일", situation=None),
        plan(location=None, observed_on=None, situation=None),
    ]))
    first = client.post(path + "/assistant", headers=auth(owner), json={"use_ai": True}).json()
    assert first["question"]["field"] == "situation"
    response = client.post(path + "/assistant", headers=auth(owner), json={"use_ai": True, "fingerprint": first["fingerprint"],
        "context": first["context"], "answers": [{"field": "situation", "answer": "보도블록이 들떠 걷기 불편했습니다."}]})
    assert response.status_code == 200 and response.json()["question"] is None
    assert post.content in response.json()["draft"]["body"]


@pytest.mark.parametrize("invalid", ["signature", "source", "answer", "expiry", "access-token"])
def test_context_rejects_tampering_changed_answers_and_expiry(monkeypatch, invalid):
    answers = [assistant.Answer(field="location", answer="공원")]
    fingerprint = "a" * 64
    token = assistant.sign_context(fingerprint, answers, ["location"])
    if invalid == "signature": token = "x" + token
    if invalid == "source": fingerprint = "b" * 64
    if invalid == "answer": answers = [assistant.Answer(field="location", answer="모름")]
    if invalid == "expiry":
        monkeypatch.setattr(assistant.time, "time", lambda: 1)
        token = assistant.sign_context(fingerprint, answers, ["location"])
    if invalid == "access-token": token = create_access_token({"sub": "1", "sv": 0})
    with pytest.raises(ValueError): assistant.read_context(token, fingerprint, answers)


def test_unavailable_ai_returns_retryable_error_without_reasking(client, case, monkeypatch):
    owner, _, _, path, auth = case
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-key")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "gemini-test")
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(side_effect=requests.Timeout()))
    response = client.post(path + "/assistant", headers=auth(owner), json={"use_ai": True})
    assert response.status_code == 503 and response.headers["retry-after"] == "10"
    assert "입력한 내용은 유지" in response.json()["detail"] and "question" not in response.json()


def test_provider_success_validates_json_and_configuration(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "../../untrusted")
    assert assistant.configuration() is None
    response = MagicMock(); response.__enter__.return_value = response; response.status_code = 200
    draft = plan(destination="proposal").model_dump()
    response.iter_content.return_value = [json.dumps({"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(draft)}]}}]}).encode()]
    monkeypatch.setattr(assistant.requests, "post", MagicMock(return_value=response))
    assert assistant.ask_gemini(facts(), True, ("synthetic", "gemini-test")).destination == "proposal"


@pytest.mark.parametrize("field,unsupported", [
    ("location", "보행자 통행이 잦은 수지구청 앞"), ("observed_on", "2026-11-10"),
    ("request", "주민 30명이 합의한 1억 원 예산 지원"),
])
def test_unsupported_model_quotes_are_ignored_without_rendering_new_facts(monkeypatch, field, unsupported):
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=plan(**{field: unsupported})))
    source = facts() | {"location": "", "observed_on": ""}
    result = assistant.generate(source, [], False, ("key", "gemini-test"))
    assert result["mode"] == "ai" and result["question"]["field"] == "location"
    draft = assistant.generate(source, [], True, ("key", "gemini-test"))["draft"]
    assert unsupported not in draft["body"] and "확인 필요" in draft["body"]
    assert source["problem"] in draft["body"] and draft["title"] == source["title"]


def test_reformatted_model_quote_cannot_replace_author_answer_or_discard_other_evidence(monkeypatch, caplog):
    source = facts() | {"location": "", "observed_on": "", "problem": "공원 앞입니다. 보도 파손이 있습니다. 보수를 요청합니다."}
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=plan(situation="보도 파손이 있습니다.", location="공원 앞", observed_on="2026-11-09", request="보수를 요청합니다.")))
    data = assistant.generate(source, [assistant.Answer(field="observed_on", answer="2026년 11월 9일")], False, ("key", "gemini-test"))
    assert data["mode"] == "ai" and data["question"] is None
    assert "2026년 11월 9일" in data["draft"]["body"] and "2026-11-09" not in data["draft"]["body"]
    assert source["problem"] in data["draft"]["body"] and "발생 장소: 확인 필요" not in data["draft"]["body"]
    assert "proposal_ai_quote_ignored field=observed_on" in caplog.text
    assert "2026-11-09" not in caplog.text and "2026년 11월 9일" not in caplog.text


def test_model_quotes_only_suppress_repeated_questions_not_rewrite_context(monkeypatch):
    original = "11월 9일 수지구청 앞의 파손된 보도를 지나갔습니다. 사고가 났다는 말은 확인하지 못했습니다. 현장 확인을 요청합니다."
    source = facts() | {"location": "", "observed_on": "", "problem": original}
    # Even misleading partial evidence cannot turn a denial into an asserted fact in the draft.
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=plan(situation="파손된 보도", location="수지구청 앞", observed_on="11월 9일", request="사고가 났다")))
    data = assistant.generate(source, [], False, ("key", "gemini-test"))
    assert data["mode"] == "ai" and data["question"] is None
    assert data["draft"]["body"] == "현황 및 문제점\n" + original
    assert not data["draft"]["request_is_default"]


def test_ai_missing_fields_ask_in_order_and_unknown_answer_is_preserved(monkeypatch):
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=plan()))
    source = facts() | {"location": "", "observed_on": ""}
    config = ("key", "gemini-test")
    assert assistant.generate(source, [], False, config)["question"]["field"] == "location"
    answers = [assistant.Answer(field="location", answer="공원 입구")]
    assert assistant.generate(source, answers, False, config)["question"]["field"] == "observed_on"
    answers.append(assistant.Answer(field="observed_on", answer="정확한 날짜는 모릅니다"))
    data = assistant.generate(source, answers, False, config)
    assert data["question"] is None and data["draft"]["request_is_default"]
    assert "정확한 날짜는 모릅니다" in data["draft"]["body"]


def test_policy_does_not_invent_effects_or_authority_and_keeps_uncertainty(monkeypatch):
    source = facts() | {"location": "", "observed_on": "", "title": "신청 절차 개선 제안",
                        "problem": "중복 신청이 불편합니다. 하나의 창구로 합치는 방안을 제안합니다. 비용 절감 여부는 모르겠습니다."}
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=plan(destination="proposal", situation="중복 신청이 불편합니다.", request="하나의 창구로 합치는 방안을 제안합니다.")))
    data = assistant.generate(source, [], False, ("key", "gemini-test"))
    assert data["question"] is None
    assert source["problem"] in data["draft"]["body"]
    assert "예상 효과와 확인 기준은 미확인" in data["draft"]["body"]
    assert "소관 부서·예산·시행 가능 여부는 미확인" in data["draft"]["body"]
