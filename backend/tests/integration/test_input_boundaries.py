"""Attack-shaped inputs stay data; use only the disposable test database."""
from datetime import datetime, timedelta
import pytest
from sqlalchemy import event
from app import models as m
from app.security import create_access_token


def auth(user):
    return {'Authorization': 'Bearer ' + create_access_token({'sub': str(user.id), 'sv': user.session_version})}


PAYLOADS = ["' OR 1=1 --", "'; DROP TABLE users; --", "' UNION SELECT password FROM users --", "$(whoami); cat /etc/passwd", "O'Reilly 동네 SQL 공부"]


@pytest.mark.parametrize('payload', PAYLOADS)
@pytest.mark.parametrize('path', ['/posts', '/volunteers', '/news/board', '/users/admin/members'])
def test_search_payloads_are_bound_parameters(client, db_session, user_factory, path, payload):
    user = user_factory(is_admin=True)
    captured = []
    connection = db_session.connection()
    def capture(conn, cursor, statement, parameters, context, executemany):
        captured.append((statement, repr(parameters)))
    event.listen(connection, 'before_cursor_execute', capture)
    try:
        response = client.get(path, params={'search': payload}, headers=auth(user))
        assert response.status_code == 200
        assert all(payload not in sql for sql, _ in captured)
        assert any(payload in parameters.replace('//', '/') for _, parameters in captured)
        assert db_session.get(m.User, user.id).nickname == user.nickname
    finally:
        event.remove(connection, 'before_cursor_execute', capture)


@pytest.mark.parametrize('payload', PAYLOADS)
def test_posts_comments_and_support_keep_commands_as_plain_data(client, db_session, user_factory, payload):
    user = user_factory()
    headers = auth(user)
    post = client.post('/posts', headers=headers, json={'title': '입력 검증', 'content': payload})
    assert post.status_code == 200
    post_id = post.json()['id']
    assert client.get(f'/posts/{post_id}').json()['content'] == payload
    comment = client.post(f'/posts/{post_id}/comments', headers=headers, json={'content': payload})
    assert comment.status_code == 200 and comment.json()['content'] == payload
    ticket = client.post('/support/tickets', headers=headers, json={'title': '검증 문의', 'content': payload, 'category': 'BUG'})
    assert ticket.status_code == 200
    assert db_session.get(m.User, user.id) is not None


@pytest.mark.parametrize('path', ['/posts', '/volunteers', '/news/board', '/users/admin/members'])
@pytest.mark.parametrize('payload', ['bad\x00text', 'x' * 101])
def test_search_invalid_text_returns_client_error(client, user_factory, path, payload):
    user = user_factory(is_admin=True)
    assert client.get(path, params={'search': payload}, headers=auth(user)).status_code == 422


@pytest.mark.parametrize('field', ['title', 'content', 'location'])
def test_activity_invalid_control_character_is_validation_error(client, user_factory, field):
    user = user_factory()
    tomorrow = datetime.utcnow() + timedelta(days=1)
    payload = {'title': '검증 활동', 'content': '합성 내용', 'location': '공원', 'capacity': 0, 'expected_minutes': 60,
               'start_date': tomorrow.isoformat(), 'end_date': (tomorrow + timedelta(hours=1)).isoformat()}
    payload[field] = 'bad\x00text'
    assert client.post('/volunteers', headers=auth(user), json=payload).status_code == 422


@pytest.mark.parametrize('value', ["1 OR 1=1", "1; DROP TABLE users", "../1", 'NaN'])
def test_numeric_route_and_filter_do_not_accept_commands(client, value):
    assert client.get('/posts', params={'region_id': value}).status_code == 422
    assert client.get('/posts/1/comment-page', params={'page': value}).status_code == 422


@pytest.mark.parametrize('bad', ['\x00', '\x01', '\x1f', '\x7f', '\ud800', '\udfff'])
@pytest.mark.parametrize('shape', ['value', 'nested', 'key'])
def test_global_json_guard_covers_nested_text_and_keys(bad, shape):
    import json
    from fastapi import Depends, FastAPI, Request
    from fastapi.testclient import TestClient
    from app.http_security import validate_request_text
    app = FastAPI(dependencies=[Depends(validate_request_text)])
    called = []
    @app.post('/write')
    async def write(request: Request):
        called.append(True)
        return await request.json()
    payload = {'text': bad} if shape == 'value' else {'nested': [{'text': bad}]} if shape == 'nested' else {bad: 'text'}
    response = TestClient(app).post('/write', content=json.dumps(payload), headers={'Content-Type': 'application/json'})
    assert response.status_code == 422
    assert called == []


def test_global_guard_preserves_unicode_form_and_binary_upload():
    from fastapi import Depends, FastAPI, Request
    from fastapi.testclient import TestClient
    from app.http_security import validate_request_text
    app = FastAPI(dependencies=[Depends(validate_request_text)])
    received_files = []
    @app.post('/form')
    async def form(request: Request):
        data = await request.form()
        upload = data.get('file')
        if upload:
            received_files.append(upload)
        return {'text': data['text'], 'bytes': list(await upload.read()) if upload else []}
    client = TestClient(app)
    text = "한글 🐲 O'Reilly\n줄바꿈\t공백"
    assert client.post('/form', data={'text': text}).json()['text'] == text
    binary = b'\x00\xff\x1f\x7f'
    response = client.post('/form', data={'text': text}, files={'file': ('test.bin', binary, 'application/octet-stream')})
    assert response.json() == {'text': text, 'bytes': list(binary)}
    assert received_files[0].file.closed
    assert client.post('/form', data={'text': 'bad\x00'}).status_code == 422
    assert client.post('/form', data={'text': 'bad\x00'}, files={'file': ('test.bin', binary)}).status_code == 422
    # httpx escapes control characters in filenames, so exercise raw multipart too.
    raw = b'--bound\r\nContent-Disposition: form-data; name="text"\r\n\r\nok\r\n--bound\r\nContent-Disposition: form-data; name="file"; filename="bad\x00.bin"\r\nContent-Type: application/octet-stream\r\n\r\n' + binary + b'\r\n--bound--\r\n'
    assert client.post('/form', content=raw, headers={'Content-Type': 'multipart/form-data; boundary=bound'}).status_code == 422
