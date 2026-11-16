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


@pytest.mark.parametrize("raw", ['{"guides":["invented"]}', '{"guides":[],"answer":"허위 안내"}', '{"guides":["report","points","news"]}'])
def test_help_rejects_model_generated_policies_and_unlisted_links(monkeypatch, raw):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value=raw))
    with pytest.raises(ValueError): service_guide.answer("질문", [], ("key", "gemini-test"))


def test_help_unknown_question_offers_support(monkeypatch):
    monkeypatch.setattr(transport, "generate", MagicMock(return_value='{"guides":[]}'))
    assert service_guide.answer("날씨", [], ("key", "gemini-test"))["links"] == [{"title": "고객센터", "href": "/support"}]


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
