from datetime import datetime
from uuid import uuid4
import pytest
from app import models as m
from app.security import create_access_token


def auth(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id), "sv": user.session_version})}


@pytest.fixture
def mail(db_session, user_factory):
    sender = user_factory(email="mail-sender@example.test", nickname="보내는이웃")
    recipient = user_factory(email="mail-recipient@example.test", nickname="받는이웃")
    outsider = user_factory(email="mail-outsider@example.test", nickname="다른이웃", is_admin=True)
    post = m.Post(title="동네 이야기", content="게시물", user_id=recipient.id, region_id=recipient.region_id)
    db_session.add(post); db_session.flush()
    return sender, recipient, outsider, post


def payload(post, **extra):
    return {"target_type": "post", "target_id": post.id, "content": "안녕하세요. 함께 이야기해요.", "request_key": str(uuid4()), **extra}


def test_mailboxes_notification_and_recipient_only_read(client, db_session, mail):
    sender, recipient, outsider, post = mail
    response = client.post("/messages", json=payload(post), headers=auth(sender))
    assert response.status_code == 201
    sent = response.json()
    assert response.headers["cache-control"] == "no-store"
    assert sent["sender_name"] == sender.nickname and not sent["incoming"]
    assert set(sent) == {"id", "sender_name", "recipient_name", "content", "is_anonymous", "is_read", "incoming", "reply_anonymous", "created_at"}
    notice = db_session.query(m.Notification).filter_by(user_id=recipient.id).one()
    assert notice.link == f"/messages?message={sent['id']}" and sent["content"] not in notice.message
    assert client.get("/messages?box=received", headers=auth(sender)).json()["total"] == 0
    assert client.get("/messages?box=sent", headers=auth(sender)).json()["total"] == 1
    assert client.get("/messages", headers=auth(recipient)).json()["items"][0]["incoming"]
    for actor in (sender, outsider):
        assert client.patch(f"/messages/{sent['id']}/read", headers=auth(actor)).status_code == 404
    assert client.get(f"/messages/{sent['id']}", headers=auth(outsider)).status_code == 404
    assert client.get("/messages", headers=auth(outsider)).json()["total"] == 0
    assert client.patch(f"/messages/{sent['id']}/read", headers=auth(recipient)).json()["is_read"]
    db_session.refresh(notice)
    assert notice.is_read


def test_anonymous_post_and_reply_never_disclose_identity(client, db_session, mail):
    sender, recipient, _, post = mail
    post.is_anonymous = True; db_session.flush()
    sent = client.post("/messages", json=payload(post, is_anonymous=True), headers=auth(sender)).json()
    assert sent["sender_name"] == sent["recipient_name"] == "익명 주민"
    incoming = client.get(f"/messages/{sent['id']}", headers=auth(recipient)).json()
    assert incoming["reply_anonymous"]
    reply = client.post("/messages", headers=auth(recipient), json=payload(post,
        target_type="message", target_id=sent["id"], is_anonymous=True)).json()
    assert reply["recipient_name"] == reply["sender_name"] == "익명 주민"
    received = client.get("/messages", headers=auth(sender)).json()
    assert received["total"] == 1
    for value in (sent, incoming, reply, received):
        assert recipient.nickname not in str(value) and sender.nickname not in str(value)
        assert "user_id" not in str(value) and "sender_id" not in str(value)
    assert all(sender.nickname not in n.message and recipient.nickname not in n.message for n in db_session.query(m.Notification))


@pytest.mark.parametrize("kind", ["post_comment", "news_comment", "volunteer", "volunteer_comment"])
def test_send_to_each_author_context(client, db_session, mail, kind):
    sender, recipient, _, post = mail
    if kind == "post_comment":
        target = m.Comment(post_id=post.id, user_id=recipient.id, content="익명 댓글", is_anonymous=True)
    elif kind == "news_comment":
        article = m.NewsArticle(query="용인시", title="뉴스", description="요약", link="https://example.test/news",
            link_hash="a" * 64, published_at=datetime.utcnow(), fetched_at=datetime.utcnow())
        db_session.add(article); db_session.flush()
        target = m.NewsComment(article_id=article.id, user_id=recipient.id, region_id=recipient.region_id, content="뉴스 댓글")
    else:
        volunteer = m.Volunteer(title="활동", content="함께", location="공원", capacity=5,
            start_date=datetime.utcnow(), end_date=datetime.utcnow(), user_id=recipient.id, region_id=recipient.region_id)
        db_session.add(volunteer); db_session.flush()
        target = volunteer if kind == "volunteer" else m.VolunteerComment(volunteer_id=volunteer.id, user_id=recipient.id, content="활동 댓글")
    db_session.add(target); db_session.flush()
    response = client.post("/messages", json=payload(post, target_type=kind, target_id=target.id), headers=auth(sender))
    assert response.status_code == 201, response.json()
    assert response.json()["recipient_name"] == ("익명 주민" if kind == "post_comment" else recipient.nickname)
    assert db_session.query(m.PrivateMessage).one().recipient_id == recipient.id


@pytest.mark.parametrize("direction", ["sender", "recipient"])
def test_block_cannot_be_bypassed_with_anonymous_send(client, db_session, mail, direction):
    sender, recipient, _, post = mail
    owner, target = (sender, recipient) if direction == "sender" else (recipient, sender)
    db_session.add(m.UserPreference(owner_id=owner.id, target_id=target.id, blocked=True)); db_session.flush()
    assert client.post("/messages", json=payload(post, is_anonymous=True), headers=auth(sender)).status_code == 403
    assert db_session.query(m.PrivateMessage).count() == db_session.query(m.Notification).count() == 0


def test_cross_region_send_and_later_blocked_reply(client, db_session, mail):
    sender, recipient, _, post = mail
    region = m.Region(name="경기도 용인시 수지구"); db_session.add(region); db_session.flush()
    recipient.region_id = recipient.residence_region_id = region.id; db_session.flush()
    sent = client.post("/messages", json=payload(post), headers=auth(sender)).json()
    db_session.add(m.UserPreference(owner_id=sender.id, target_id=recipient.id, blocked=True)); db_session.flush()
    assert client.post("/messages", json=payload(post, target_type="message", target_id=sent["id"]), headers=auth(recipient)).status_code == 403


def test_missing_deleted_self_and_outgoing_reply_targets(client, db_session, mail):
    sender, recipient, outsider, post = mail
    assert client.post("/messages", json=payload(post), headers=auth(recipient)).status_code == 400
    assert client.post("/messages", json=payload(post, target_id=99999999), headers=auth(sender)).status_code == 404
    comment = m.Comment(post_id=post.id, user_id=recipient.id, content="", deleted=True)
    db_session.add(comment); db_session.flush()
    assert client.post("/messages", json=payload(post, target_type="post_comment", target_id=comment.id), headers=auth(sender)).status_code == 404
    sent = client.post("/messages", json=payload(post), headers=auth(sender)).json()
    for actor in (sender, outsider):
        assert client.post("/messages", json=payload(post, target_type="message", target_id=sent["id"]), headers=auth(actor)).status_code == 404


@pytest.mark.parametrize("override", [{"content":"  "}, {"content":"x"*2001}, {"content":"<script>alert(1)</script>"},
    {"content":"bad\x00"}, {"target_type":"user"}, {"target_id":0}, {"request_key":"invalid"}, {"sender_id":1}])
def test_message_validation(client, mail, override):
    sender, _, _, post = mail
    assert client.post("/messages", json=payload(post, **override), headers=auth(sender)).status_code == 422


def test_authentication_and_community_gate(client, db_session, mail):
    sender, _, _, post = mail
    assert client.get("/messages").status_code == 401
    assert client.post("/messages", json=payload(post)).status_code == 401
    sender.residence_verified_at = None; db_session.flush()
    assert client.post("/messages", json=payload(post), headers=auth(sender)).status_code == 403


def test_retry_deduplication_conflict_and_rate_limit(client, db_session, mail):
    sender, _, _, post = mail
    first = payload(post)
    response = client.post("/messages", json=first, headers=auth(sender))
    assert client.post("/messages", json=first, headers=auth(sender)).json()["id"] == response.json()["id"]
    assert client.post("/messages", json=first | {"content":"다른 내용"}, headers=auth(sender)).status_code == 409
    for _ in range(9):
        assert client.post("/messages", json=payload(post), headers=auth(sender)).status_code == 201
    limited = client.post("/messages", json=payload(post), headers=auth(sender))
    assert limited.status_code == 429 and limited.headers["retry-after"] == "60"
    assert client.post("/messages", json=first, headers=auth(sender)).status_code == 201
    assert db_session.query(m.PrivateMessage).count() == db_session.query(m.Notification).count() == 10


def test_pagination_and_account_deletion(client, db_session, mail):
    sender, recipient, _, post = mail
    sent = client.post("/messages", json=payload(post), headers=auth(sender)).json()
    for i in range(22):
        db_session.add(m.PrivateMessage(sender_id=sender.id, recipient_id=recipient.id, sender_name=sender.nickname,
            recipient_name=recipient.nickname, content=f"쪽지 {i}", request_key=str(uuid4()), request_hash="b"*64))
    db_session.flush()
    first = client.get("/messages", headers=auth(recipient)).json()
    last = client.get("/messages?page=99", headers=auth(recipient)).json()
    assert first["total"] == 23 and len(first["items"]) == 20
    assert last["current_page"] == 2 and len(last["items"]) == 3
    assert not {r["id"] for r in first["items"]} & {r["id"] for r in last["items"]}
    from app.services.accounts import delete_account
    delete_account(db_session, sender.id)
    assert db_session.query(m.PrivateMessage).count() == 0
    assert not db_session.query(m.Notification).filter_by(link=f"/messages?message={sent['id']}").first()
