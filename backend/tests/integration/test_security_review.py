from io import BytesIO
from types import SimpleNamespace
import pytest
from fastapi import HTTPException
from PIL import Image
from app import models as m
from app.security import create_access_token
from app.uploads import read_image


def auth(user):
    return {'Authorization': 'Bearer ' + create_access_token({'sub': str(user.id), 'sv': user.session_version})}


def test_anonymous_identity_hidden_across_public_and_followed_responses(client, db_session, user_factory):
    owner = user_factory()
    viewer = user_factory(email='viewer@example.test')
    post = m.Post(user_id=owner.id, region_id=owner.region_id, title='anonymous', content='text', is_anonymous=True)
    db_session.add(post); db_session.flush()
    comment = m.Comment(post_id=post.id, user_id=owner.id, content='anonymous comment', is_anonymous=True)
    db_session.add_all([comment, m.IssueFollow(user_id=viewer.id, post_id=post.id)]); db_session.flush()
    paths = [(f'/posts/{post.id}', lambda x: [x]), ('/posts', lambda x: x['items']),
             ('/posts/hot', lambda x: x), (f'/posts/{post.id}/comments', lambda x: x),
             ('/users/me/followed-issues', lambda x: x)]
    for path, rows in paths:
        response = client.get(path, headers=auth(viewer))
        assert response.status_code == 200
        for row in rows(response.json()):
            assert row['user_id'] is None
            assert row['author_nickname'] == '익명 주민'
            assert not row['is_owner']
    mine = client.get(f'/posts/{post.id}', headers=auth(owner)).json()
    assert mine['user_id'] is None and mine['is_owner'] is True
    assert client.get(f'/posts/{post.id}/comments', headers=auth(owner)).json()[0]['is_owner'] is True
    assert client.get(f'/posts/{post.id}').json()['is_owner'] is False
    db_session.refresh(post)
    assert post.user_id == owner.id  # serialization must not erase stored ownership
    assert client.patch(f'/posts/{post.id}', headers=auth(viewer), json={'title':'stolen'}).status_code == 403


def test_nonanonymous_author_id_still_visible(client, db_session, user_factory):
    owner = user_factory()
    post = m.Post(user_id=owner.id, region_id=owner.region_id, title='public', content='text', is_anonymous=False)
    db_session.add(post); db_session.flush()
    assert client.get(f'/posts/{post.id}').json()['user_id'] == owner.id


def test_location_limit_stops_provider_calls(client, monkeypatch):
    from app.routers import regions
    calls = []
    def provider(*args, **kwargs):
        calls.append(1)
        return SimpleNamespace(status_code=200, raise_for_status=lambda: None,
            json=lambda: {'documents':[{'region_type':'H','region_2depth_name':'용인시 기흥구'}]})
    monkeypatch.setenv('KAKAO_REST_API_KEY', 'synthetic-test-key')
    monkeypatch.setattr(regions.requests, 'get', provider)
    for _ in range(30):
        assert client.get('/regions/location?latitude=37&longitude=127').status_code == 200
    response = client.get('/regions/location?latitude=37&longitude=127')
    assert response.status_code == 429 and response.headers['retry-after']
    assert len(calls) == 30


def test_password_limit_by_account_survives_ip_bucket_reset(client, user_factory):
    user = user_factory()
    payload = {'current_password':'wrong-password','new_password':'Changed-pass-123!'}
    for _ in range(5):
        assert client.post('/account/password', headers=auth(user), json=payload).status_code == 400
    assert client.post('/account/password', headers=auth(user), json=payload).status_code == 429
    limiter = client.app.state.request_limiter
    limiter.buckets = {key:value for key,value in limiter.buckets.items() if key[0] == 'password-user'}
    assert client.post('/account/password', headers=auth(user), json=payload).status_code == 429


@pytest.mark.parametrize('kind', ['PNG', 'JPEG', 'WEBP'])
def test_image_reencode_removes_metadata_and_trailing_payload(kind):
    image = Image.new('RGB', (3, 3), 'red')
    stream = BytesIO()
    exif = Image.Exif(); exif[270] = 'private-location-metadata'
    image.save(stream, format=kind, exif=exif)
    encoded, extension = read_image(SimpleNamespace(file=BytesIO(stream.getvalue() + b'<script>trailing-payload</script>')))
    with Image.open(BytesIO(encoded)) as result:
        result.load()
        assert result.size == (3,3)
        assert not result.getexif()
    assert b'trailing-payload' not in encoded and b'private-location-metadata' not in encoded


@pytest.mark.parametrize('data', [b'\x89PNG\r\n\x1a\nnot-image', b'\xff\xd8\xffnot-image', b'RIFF0000WEBP0000'])
def test_fake_image_signature_rejected(data):
    with pytest.raises(HTTPException) as error:
        read_image(SimpleNamespace(file=BytesIO(data)))
    assert error.value.status_code == 400


def test_image_pixel_limit_and_animation_rejected(monkeypatch):
    import app.uploads as uploads
    stream=BytesIO(); Image.new('RGB',(3,3)).save(stream,format='PNG')
    monkeypatch.setattr(uploads, 'MAX_IMAGE_PIXELS', 8)
    with pytest.raises(HTTPException): read_image(SimpleNamespace(file=BytesIO(stream.getvalue())))
    monkeypatch.setattr(uploads, 'MAX_IMAGE_PIXELS', 100)
    stream=BytesIO(); Image.new('RGB',(3,3),'red').save(stream,format='PNG',save_all=True,append_images=[Image.new('RGB',(3,3),'blue')])
    with pytest.raises(HTTPException): read_image(SimpleNamespace(file=BytesIO(stream.getvalue())))
