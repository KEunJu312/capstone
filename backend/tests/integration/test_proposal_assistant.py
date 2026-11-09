import json
from datetime import date
from unittest.mock import MagicMock

import pytest
import requests
from app import models
from app.security import create_access_token
from app.services import proposal_assistant as assistant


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
    result = client.post(path + "/assistant", headers=auth(owner), json={"use_ai": True}).json()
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


def test_ai_requires_opt_in_and_respects_budget(client, case, monkeypatch):
    owner, _, _, path, auth = case
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-key")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "gemini-test")
    call = MagicMock(return_value=assistant.ModelDraft(missing=None, title="제안", body="제도 개선 검토 요청", destination="proposal"))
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
    def change(*args):
        post.content = "변경됨"; db_session.flush()
        return original(*args)
    monkeypatch.setattr(assistant, "generate", change)
    assert client.post(path + "/assistant", headers=auth(owner), json={}).status_code == 409


def test_session_revoked_during_generation_is_rejected(client, case, db_session, monkeypatch):
    owner, _, _, path, auth = case
    original = assistant.generate
    def revoke(*args):
        owner.session_version += 1; db_session.flush()
        return original(*args)
    monkeypatch.setattr(assistant, "generate", revoke)
    assert client.post(path + "/assistant", headers=auth(owner), json={}).status_code == 401


def test_all_three_answers_finish_without_further_questions():
    source = facts() | {"location": "", "observed_on": ""}
    answers = [assistant.Answer(field=field, answer="확인 필요") for field in assistant.QUESTIONS]
    data = assistant.generate(source, answers, False)
    assert data["question"] is None and data["draft"] is not None


def facts():
    return {"title": "제목", "problem": "공원 통행 불편", "location": "공원", "observed_on": "2026-01-01", "request": "", "affected": "", "success_criterion": ""}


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
    draft = assistant.ModelDraft(missing="location", title="행정 절차 개선", body="모델 본문", destination="proposal",
        proposal_sections=assistant.ProposalSections(overview="접수 절차 간소화", problem="중복 접수", improvement="접수 일원화", expected_effect="중복 감소", actions="담당기관 협의 필요"))
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(return_value=draft))
    data = assistant.generate(facts() | {"request": "접수 일원화", "location": ""}, [], False, ("key", "gemini-test"))
    assert data["question"] is None and "개요\n접수 절차 간소화" in data["draft"]["body"]
    assert "예상 효과 (검증 전): 중복 감소" in data["draft"]["body"]
    complaint = assistant.generate(facts(), [], True, ("key", "gemini-test"), "complaint")
    assert complaint["destination"]["kind"] == "complaint" and "발생 장소:" in complaint["draft"]["body"]
    with pytest.raises(ValueError):
        assistant.ProposalSections(overview="<script>alert(1)</script>", problem="문제", improvement="개선", expected_effect="효과", actions="협의")


def test_official_form_is_unchanged_source_file():
    import hashlib
    from pathlib import Path
    form = Path(__file__).resolve().parents[3] / "frontend/public/forms/yongin-citizen-proposal-20230731.hwp"
    assert hashlib.sha256(form.read_bytes()).hexdigest() == "7b44060443a0fd08d8569bc9889f7a738f036cf3a5e98936189101509fa5e7ed"


def test_redacts_common_identifiers_and_never_reasks_known_answer(monkeypatch):
    call = MagicMock(return_value=assistant.ModelDraft(missing="request", title="정비", body="현장 확인 요청", destination="complaint"))
    monkeypatch.setattr(assistant, "ask_gemini", call)
    source = facts() | {"problem": "a@example.test 010-1234-5678 900101-1234567"}
    result = assistant.generate(source, [assistant.Answer(field="request", answer="모르겠습니다")], False, ("key", "gemini-test"))
    assert result["question"] is None
    sent = json.dumps(call.call_args.args[0])
    assert all(secret not in sent for secret in ("a@example.test", "010-1234-5678", "900101-1234567"))


@pytest.mark.parametrize("error", [requests.Timeout(), ValueError("private provider text")])
def test_ai_failure_returns_honest_fallback_and_preserves_answers(monkeypatch, caplog, error):
    monkeypatch.setattr(assistant, "ask_gemini", MagicMock(side_effect=error))
    result = assistant.generate(facts(), [assistant.Answer(field="request", answer="청소 요청")], True, ("key", "gemini-test"))
    assert result["mode"] == "basic" and "AI 응답을 받지 못해" in result["notice"]
    assert "청소 요청" in result["draft"]["body"] and "private provider text" not in caplog.text


@pytest.mark.parametrize("invalid", ["html", "url", "truncated", "oversize", "redirect", "malformed", "invalid_parts", "missing_sections"])
def test_provider_payload_validation_and_bounded_transport(monkeypatch, invalid):
    draft = {"missing": None, "title": "제목", "body": "본문", "destination": "complaint"}
    if invalid == "html": draft["body"] = "<script>alert(1)</script>"
    if invalid == "url": draft["destination"] = "https://untrusted.example"
    if invalid == "missing_sections": draft["destination"] = "proposal"
    response = MagicMock(); response.__enter__.return_value = response
    response.status_code = 302 if invalid == "redirect" else 200
    raw = json.dumps({"candidates": [{"finishReason": "MAX_TOKENS" if invalid == "truncated" else "STOP", "content": {"parts": [{"text": json.dumps(draft)}]}}]}).encode()
    if invalid == "oversize": raw = b"x" * 150001
    if invalid == "malformed": raw = b"not-json"
    if invalid == "invalid_parts": raw = b'{"candidates":[{"finishReason":"STOP","content":{"parts":["invalid"]}}]}'
    response.iter_content.return_value = [raw]
    post = MagicMock(return_value=response); monkeypatch.setattr(assistant.requests, "post", post)
    with pytest.raises(ValueError): assistant.ask_gemini(facts(), True, ("synthetic", "gemini-test"))
    assert post.call_args.kwargs["timeout"] == (3, 25) and post.call_args.kwargs["allow_redirects"] is False


def test_provider_success_validates_json_and_configuration(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "../../untrusted")
    assert assistant.configuration() is None
    response = MagicMock(); response.__enter__.return_value = response; response.status_code = 200
    draft = {"missing": None, "title": "제목", "body": "본문", "destination": "proposal", "proposal_sections": {
        "overview": "접수 일원화", "problem": "중복 접수", "improvement": "단일 창구", "expected_effect": "중복 감소 예상", "actions": "담당기관 검토 필요"}}
    response.iter_content.return_value = [json.dumps({"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": json.dumps(draft)}]}}]}).encode()]
    monkeypatch.setattr(assistant.requests, "post", MagicMock(return_value=response))
    assert assistant.ask_gemini(facts(), True, ("synthetic", "gemini-test")).destination == "proposal"
