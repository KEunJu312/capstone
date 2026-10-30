from datetime import datetime, timedelta

from sqlalchemy import event

from app import models as m


def make_content(db, owner, anonymous=False):
    post = m.Post(user_id=owner.id, region_id=owner.region_id, title="프로필 확인 글", content="본문", is_anonymous=anonymous)
    activity = m.Volunteer(user_id=owner.id, region_id=owner.region_id, title="프로필 확인 활동", content="본문",
        location="공원", capacity=5, start_date=datetime.utcnow(), end_date=datetime.utcnow()+timedelta(days=1))
    db.add_all([post, activity]); db.flush()
    return post.id, activity.id


def test_detail_profiles_share_current_nickname_and_photo_without_email_or_extra_user_query(client, db_session, user_factory):
    owner = user_factory(nickname="사진이웃")
    owner.profile_image_url = "/uploads/profile_" + "a"*32 + ".png"
    db_session.flush()
    post_id, activity_id = make_content(db_session, owner)
    email, photo = owner.email, owner.profile_image_url
    statements = []
    def capture(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"): statements.append(statement)
    connection = db_session.connection()
    event.listen(connection, "before_cursor_execute", capture)
    try:
        for path, expected_selects in ((f"/posts/{post_id}", 4), (f"/volunteers/{activity_id}", 1)):
            db_session.expire_all(); statements.clear()
            response = client.get(path)
            assert response.status_code == 200
            assert len(statements) == expected_selects
            assert response.json()["author_nickname"] == "사진이웃"
            assert response.json()["author_profile_image_url"] == photo
            assert email not in response.text and "email" not in response.json()
    finally:
        event.remove(connection, "before_cursor_execute", capture)
    for path in ("/posts", "/posts/hot", "/volunteers"):
        response = client.get(path)
        assert response.status_code == 200
        assert "author_profile_image_url" not in response.text and photo not in response.text
    owner.nickname = "바뀐이웃"; owner.profile_image_url = None
    db_session.flush()
    for path in (f"/posts/{post_id}", f"/volunteers/{activity_id}"):
        response = client.get(path)
        assert response.json()["author_nickname"] == "바뀐이웃"
        assert response.json()["author_profile_image_url"] is None


def test_anonymous_post_never_exposes_author_photo(client, db_session, user_factory):
    owner = user_factory(nickname="숨길닉네임")
    owner.profile_image_url = "/uploads/profile_" + "b"*32 + ".jpg"
    db_session.flush()
    post_id, _ = make_content(db_session, owner, anonymous=True)
    response = client.get(f"/posts/{post_id}")
    assert response.status_code == 200
    assert response.json()["author_nickname"] == "익명 주민"
    assert response.json()["author_profile_image_url"] is None
    assert owner.nickname not in response.text and owner.profile_image_url not in response.text


def test_default_profile_uses_neighbor_name_without_email_fallback(client, db_session, user_factory):
    owner = user_factory(); owner.nickname = None; owner.profile_image_url = None
    db_session.flush()
    post_id, activity_id = make_content(db_session, owner)
    for path in (f"/posts/{post_id}", f"/volunteers/{activity_id}"):
        response = client.get(path)
        assert response.status_code == 200
        assert response.json()["author_nickname"] == "동네 이웃"
        assert response.json()["author_profile_image_url"] is None
        assert owner.email not in response.text
