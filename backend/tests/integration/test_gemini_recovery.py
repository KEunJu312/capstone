import json
from unittest.mock import MagicMock

import pytest
import requests

from app.services import gemini_transport as transport, service_guide


def response(status=200, retry_after=None, text='{"guides":["report"]}'):
    value = MagicMock()
    value.__enter__.return_value = value
    value.status_code = status
    value.headers = {} if retry_after is None else {"Retry-After": retry_after}
    value.iter_content.return_value = [json.dumps({"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": text}]}}]}).encode()]
    return value


@pytest.mark.parametrize("failure", [429, 500, 502, 503, 504, requests.Timeout(), requests.ConnectionError()])
def test_transient_failure_retries_once_and_counts_every_attempt(monkeypatch, failure, caplog):
    caplog.set_level("INFO")
    post = MagicMock(side_effect=[response(failure) if isinstance(failure, int) else failure, response()])
    monkeypatch.setattr(transport.requests, "post", post)
    sleep = MagicMock(); monkeypatch.setattr(transport.time, "sleep", sleep)
    budget = MagicMock()
    result = transport.generate({}, ("synthetic-private-key", "gemini-test"), "test", budget)
    assert result == '{"guides":["report"]}' and post.call_count == budget.call_count == 2
    sleep.assert_called_once_with(1.0)
    assert "attempt=2 status=200" in caplog.text and "synthetic-private-key" not in caplog.text


@pytest.mark.parametrize("status,header,count", [(400,None,1),(401,None,1),(403,None,1),(404,None,1),(429,"60",1),(503,"invalid",1),(503,"2",2),(503,None,2)])
def test_permanent_errors_and_long_waits_do_not_loop(monkeypatch, status, header, count):
    post = MagicMock(return_value=response(status, header))
    monkeypatch.setattr(transport.requests, "post", post)
    monkeypatch.setattr(transport.time, "sleep", MagicMock())
    with pytest.raises(transport.Unavailable): transport.generate({}, ("key", "gemini-test"), "test")
    assert post.call_count == count


def test_retry_budget_exhaustion_stops_before_second_external_call(monkeypatch):
    from fastapi import HTTPException
    post = MagicMock(return_value=response(503))
    monkeypatch.setattr(transport.requests, "post", post)
    monkeypatch.setattr(transport.time, "sleep", MagicMock())
    with pytest.raises(HTTPException):
        transport.generate({}, ("key", "gemini-test"), "test", MagicMock(side_effect=[None, HTTPException(429)]))
    assert post.call_count == 1


def test_help_uses_only_reviewed_answers_and_redacts_identifiers(monkeypatch):
    call = MagicMock(return_value='{"guides":["rejection","report"]}')
    monkeypatch.setattr(transport, "generate", call)
    answer = service_guide.answer("보고서 반려 a@example.test", ["010-1234-5678"], ("key", "gemini-test"))
    assert "반려 시각부터" in answer["answer"] and "활동 종료 후" in answer["answer"]
    assert all(row["href"] == service_guide.ACTIVITY for row in answer["links"])
    sent = json.dumps(call.call_args.args[0])
    assert "a@example.test" not in sent and "010-1234-5678" not in sent


@pytest.mark.parametrize("raw", ['{"guides":["invented"]}', '{"guides":[],"answer":"허위 안내"}', '{"guides":["report","points","news","shop"]}'])
def test_help_rejects_model_generated_policies_and_unlisted_links(monkeypatch, raw):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value=raw))
    with pytest.raises(ValueError): service_guide.answer("질문", [], ("key", "gemini-test"))


def test_help_unknown_question_offers_support(monkeypatch):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value='{"guides":[]}'))
    assert service_guide.answer("날씨", [], ("key", "gemini-test"))["links"] == [{"title": "고객센터", "href": "/support"}]


@pytest.mark.parametrize("kind", list(service_guide.CLARIFICATIONS))
def test_help_clarifies_ambiguous_topics_with_reviewed_choices(monkeypatch, kind):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value=json.dumps({"guides":[], "clarify":kind})))
    result = service_guide.answer("어떻게 해요?", [], ("key", "gemini-test"))
    assert result["links"] == []
    assert result["answer"] == service_guide.CLARIFICATIONS[kind][0]
    assert result["suggestions"] == service_guide.CLARIFICATIONS[kind][1]


@pytest.mark.parametrize("key", list(service_guide.GUIDES))
def test_help_catalog_routes_exist_and_answers_cannot_be_generated(monkeypatch, key):
    from pathlib import Path
    from urllib.parse import urlsplit
    monkeypatch.setattr(transport, "generate", MagicMock(return_value=json.dumps({"guides":[key,key]})))
    result = service_guide.answer("이용 문의", [], ("key", "gemini-test"))
    title, content, href = service_guide.GUIDES[key]
    assert result["answer"] == content and result["links"] == [{"title":title+" 안내", "href":href}]
    path = urlsplit(href)
    assert not path.netloc and not path.scheme
    app = Path(__file__).resolve().parents[3] / "frontend" / "app"
    assert (app / path.path.lstrip("/") / "page.tsx").is_file()


def test_help_mission_deadline_and_currency_are_not_misrepresented(monkeypatch):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value='{"guides":["mission_review","currency","balance"]}'))
    result = service_guide.answer("미션 반려됐는데 포인트는 실제 돈인가요?", [], ("key", "gemini-test"))
    assert "해당 미션 당일" in result["answer"] and "같은 미션이 오늘 진행 중" in result["answer"]
    assert "실제 화폐는 아닙니다" in result["answer"] and "조회하지 않습니다" in result["answer"]


def test_help_followup_context_is_redacted_and_only_reviewed_suggestions_return(monkeypatch):
    call = MagicMock(return_value='{"guides":["shop"],"clarify":null}')
    monkeypatch.setattr(transport, "generate", call)
    result = service_guide.answer("그건 어디서 써요?", ["010-1111-2222 포인트 상점"], ("key", "gemini-test"))
    contents = call.call_args.args[0]["contents"]
    sent = json.loads(contents[0]["parts"][0]["text"])
    assert sent["question"] == "그건 어디서 써요?"
    assert "010-1111-2222" not in str(sent) and "포인트 상점" in sent["previous_questions"][0]
    assert result["suggestions"] == service_guide.FOLLOWUPS["shop"]


def test_unspecified_rejection_asks_which_review_without_ai_call(monkeypatch):
    call = MagicMock(); monkeypatch.setattr(transport, "generate", call)
    result = service_guide.answer("인증 반려됐어요", [], ("key", "gemini-test"))
    assert result["answer"] == service_guide.CLARIFICATIONS["verification"][0]
    call.assert_not_called()


@pytest.mark.parametrize("selected,expected", [("points","mission"),("rejection","mission_review"),("report","mission_review")])
def test_mission_context_cannot_receive_volunteer_policy(monkeypatch, selected, expected):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value=json.dumps({"guides":[selected]})))
    result = service_guide.answer("그럼 언제 처리돼요?", ["데일리 미션 이용 방법"], ("key", "gemini-test"))
    assert result["answer"] == service_guide.GUIDES[expected][1]


@pytest.mark.parametrize("question", ["봉사 보고서 반려면요?", "지역 참여 활동이 반려되면요?", "활동 인증 반려면요?"])
def test_new_explicit_volunteer_topic_is_not_overridden_by_old_mission_question(monkeypatch, question):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value='{"guides":["rejection"]}'))
    result = service_guide.answer(question, ["데일리 미션 이용 방법"], ("key", "gemini-test"))
    assert "새로 7일" in result["answer"]


def test_latest_mission_context_takes_precedence_over_older_volunteer_question(monkeypatch):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value='{"guides":["points"]}'))
    result = service_guide.answer("그럼 포인트는 언제 받아요?", ["봉사 보고서", "미션 활동은요?"], ("key", "gemini-test"))
    assert result["answer"] == service_guide.GUIDES["mission"][1]


def test_previous_reviewed_answer_supplies_missing_subject_and_ignores_raw_answer(monkeypatch):
    call=MagicMock(return_value='{"guides":["rejection"]}')
    monkeypatch.setattr(transport,"generate",call)
    result=service_guide.answer("반려되면요?", ["사진이요"], ("key","gemini-test"), previous={"guides":["mission_review"]})
    assert result['context']['guides']==['mission_review']
    assert result['answer']==service_guide.GUIDES['mission_review'][1]
    sent=json.loads(call.call_args.args[0]['contents'][0]['parts'][0]['text'])
    assert sent['previous_answer']==service_guide.GUIDES['mission_review'][1]
    with pytest.raises(ValueError):
        service_guide.answer("질문",[],("key","gemini-test"),previous={"guides":["mission"],"answer":"승인해준다"})


def test_explicit_new_topic_wins_over_last_assistant_answer(monkeypatch):
    monkeypatch.setattr(transport,'generate',MagicMock(return_value='{"guides":["rejection"]}'))
    result=service_guide.answer('봉사 보고서 반려는요?',[],('key','gemini-test'),previous={'guides':['mission_review']})
    assert result['answer']==service_guide.GUIDES['rejection'][1]


@pytest.mark.parametrize('context',[{'guides':['unknown']},{'guides':['mission']*4},{'guides':[],'clarify':'unknown'},{'guides':[],'answer':'임의 정책'}])
def test_public_help_rejects_unreviewed_context_before_provider(client,monkeypatch,context):
    call=MagicMock();monkeypatch.setattr(service_guide,'answer',call)
    assert client.post('/support/assistant',json={'question':'그 다음은요?','context':context}).status_code==422
    call.assert_not_called()


@pytest.mark.parametrize("body", [{"question":" "},{"question":"x"*501},{"question":"<script>bad</script>"},{"question":"질문","history":["x"]*4},{"question":"질문","history":["x"*501]}])
def test_public_help_validates_input_before_provider(client, monkeypatch, body):
    call = MagicMock(); monkeypatch.setattr(service_guide, "answer", call)
    assert client.post("/support/assistant", json=body).status_code == 422
    call.assert_not_called()


def test_public_help_guest_budget_and_disabled_provider(client, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert client.post("/support/assistant", json={"question":"사용 방법"}).status_code == 503
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "gemini-test")
    call = MagicMock(return_value={"answer":"안내", "links":[]}); monkeypatch.setattr(service_guide, "answer", call)
    for _ in range(12): assert client.post("/support/assistant", json={"question":"사용 방법"}).status_code == 200
    assert client.post("/support/assistant", json={"question":"사용 방법"}).status_code == 429
    assert call.call_count == 12


def test_public_help_provider_failure_is_safe_and_retryable(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "gemini-test")
    monkeypatch.setattr(service_guide, "answer", MagicMock(side_effect=ValueError("secret provider body")))
    response = client.post("/support/assistant", json={"question":"사용 방법"})
    assert response.status_code == 503 and response.headers["retry-after"] == "10"
    assert "secret" not in response.text and "질문은 유지" in response.json()["detail"]


def test_public_help_retry_counts_shared_daily_budget(client, db_session, monkeypatch):
    from app.account_flows import digest
    from app.models import SecurityWindow
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic")
    monkeypatch.setenv("PROPOSAL_AI_MODEL", "gemini-test")
    monkeypatch.setattr(transport.requests, "post", MagicMock(side_effect=[response(503), response()]))
    monkeypatch.setattr(transport.time, "sleep", MagicMock())
    result = client.post("/support/assistant", json={"question":"보고서 기한"})
    assert result.status_code == 200 and "7일" in result.json()["answer"]
    db_session.expire_all()
    assert db_session.get(SecurityWindow, digest("proposal-ai-global:generation")).count == 2
