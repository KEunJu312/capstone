from datetime import datetime, timezone, timedelta
import logging
import json
from email.utils import format_datetime
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from app import models
from app.schemas import PostCreate
from app.services import news
from app.security import create_access_token


def auth(user):
    return {'Authorization':'Bearer '+create_access_token({'sub':str(user.id)})}


def test_plain_text_rejects_executable_markup(client, user_factory):
    user = user_factory()
    for content in ('<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '&lt;svg onload=alert(1)&gt;'):
        response = client.post('/posts', headers=auth(user), json={'title':'테스트','content':content})
        assert response.status_code == 422
    assert PostCreate(title='동네 소식', content='안전한 일반 텍스트').content == '안전한 일반 텍스트'


def test_owner_and_admin_permissions(client, user_factory, db_session):
    owner = user_factory()
    other = user_factory(email='other@example.test')
    admin_email_only = user_factory(email='admin@test.com', is_admin=False)
    post = models.Post(title='비공개 수정', content='원본', user_id=owner.id, region_id=owner.region_id)
    db_session.add(post); db_session.flush()
    assert client.patch(f'/posts/{post.id}', headers=auth(other),json={'content':'변경'}).status_code == 403
    assert client.get('/admin/api-metrics',headers=auth(admin_email_only)).status_code == 403
    assert client.patch('/shop/coupons/barcode/TEST-COUPON-1/deduct',json={'deduct_amount':1}).status_code == 401


def test_coupon_deduction_validates_amount_and_authority(client, user_factory):
    admin = user_factory(is_admin=True)
    for amount in (0, -1):
        assert client.patch('/shop/coupons/barcode/TEST-COUPON-1/deduct',headers=auth(admin),json={'deduct_amount':amount}).status_code == 422


def test_envelope_legacy_204_errors_and_metrics(client, user_factory, caplog):
    admin = user_factory(is_admin=True)
    legacy = client.get('/regions')
    assert isinstance(legacy.json(),list)
    response = client.get('/regions',headers={'X-API-Envelope':'1'})
    assert response.json()['success'] is True
    assert response.json()['data'] == legacy.json()
    assert response.json()['request_id'] == response.headers['x-request-id']
    error = client.get('/missing-resource',headers={'X-API-Envelope':'1'})
    assert error.status_code == 404 and error.json()['success'] is False
    metrics = client.get('/admin/api-metrics',headers=auth(admin)).json()
    assert metrics['total'] >= 3 and metrics['failure'] >= 1
    assert metrics['success_rate'] + metrics['failure_rate'] == pytest.approx(1)
    post = client.post('/posts',headers=auth(admin),json={'title':'제목','content':'내용'}).json()
    deleted = client.delete(f"/posts/{post['id']}",headers={**auth(admin),'X-API-Envelope':'1'})
    assert deleted.status_code == 204 and deleted.content == b''


def test_news_reads_db_only_and_normalizes_provider(client, db_session, monkeypatch):
    def forbidden(*a, **k):
        raise AssertionError('User reads must not call the provider')
    monkeypatch.setattr(news.requests,'get', forbidden)
    now = datetime.now(timezone.utc)
    row = news.normalize({'title':'<b>동네</b> &amp; 소식','originallink':'https://example.test/news/1',
        'pubDate':format_datetime(news.datetime.now(timezone.utc)-timedelta(hours=1))},'용인시', now)
    db_session.add(models.NewsArticle(**row));db_session.flush()
    result = client.get('/news',params={'query':'테스트 뉴스'})
    assert result.status_code == 200
    assert result.json()[0]['title'] == '동네 & 소식'
    assert client.get('/news',params={'query':'unknown'}).json() == result.json()
    with pytest.raises(ValueError):
        news.normalize({'title':'뉴스','link':'javascript:alert(1)','pubDate':'bad'},'q',now)


def test_missing_news_keys_does_not_make_request(monkeypatch):
    monkeypatch.delenv('NAVER_NEWS_CLIENT_ID',raising=False)
    monkeypatch.delenv('NAVER_NEWS_CLIENT_SECRET',raising=False)
    assert news.collect_news()['status'] == 'missing_credentials'


def test_news_upsert_and_provider_failure_preserve_cache(db_session, monkeypatch):
    # Isolate this test from successful real-world collection dates.
    class TestDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2099, 1, 1, 0, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(news, 'datetime', TestDateTime)
    from sqlalchemy.orm import Session
    connection = db_session.connection()
    monkeypatch.setattr(news, 'SessionLocal', lambda: Session(bind=connection, join_transaction_mode='create_savepoint'))
    monkeypatch.setenv('NAVER_NEWS_CLIENT_ID','test-only')
    monkeypatch.setenv('NAVER_NEWS_CLIENT_SECRET','test-only')
    monkeypatch.setenv('NEWS_QUERIES','batch-test')
    class Response:
        def raise_for_status(self): pass
        def json(self):
            return {'items':[{'title':'<b>새 뉴스</b>', 'link':'https://example.test/batch',
                              'pubDate':format_datetime(news.datetime.now(timezone.utc)-timedelta(hours=1))}]}
    monkeypatch.setattr(news.requests,'get',lambda *a,**k: Response())
    assert news.collect_news()['upserted'] == 1
    assert news.collect_news()['status'] == 'already_completed'
    assert news.collect_news(force=True)['status'] == 'already_completed'
    assert db_session.query(models.NewsArticle).count() == 1
    def unavailable(*a,**k):
        raise news.requests.Timeout('provider unavailable')
    monkeypatch.setattr(news.requests,'get',unavailable)
    db_session.query(models.NewsSyncRun).delete(); db_session.query(models.NewsArticle).update({'edition_date': None}); db_session.flush()
    with pytest.raises(news.requests.Timeout):
        news.collect_news(force=True)
    assert db_session.query(models.NewsArticle).count() == 1


def test_image_upload_rejects_disguised_html_and_oversize():
    from io import BytesIO
    from types import SimpleNamespace
    from app.uploads import read_image, MAX_IMAGE_BYTES
    for content in (b'<html><script>alert(1)</script></html>', b'x'*(MAX_IMAGE_BYTES+1)):
        with pytest.raises(HTTPException):
            read_image(SimpleNamespace(file=BytesIO(content),filename='image.png'))
    with pytest.raises(HTTPException):
        read_image(SimpleNamespace(file=BytesIO(b'\x89PNG\r\n\x1a\n' + b'test')))


def test_unhandled_error_contract_and_safe_request_log(monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.observability import install_observability, logger
    records=[]
    monkeypatch.setattr(logger,'error',lambda message:records.append(json.loads(message)))
    app=FastAPI()
    install_observability(app)
    @app.get('/broken')
    def broken():
        raise RuntimeError('sensitive-value-must-not-leak')
    with TestClient(app) as api:
        result=api.get('/broken?token=do-not-log',headers={'X-API-Envelope':'1'})
    assert result.status_code==500
    assert result.json()['success'] is False
    assert 'sensitive-value' not in result.text
    assert records[-1]['status']==500
    assert 'do-not-log' not in json.dumps(records)


def test_news_migration_upgrade_repeat_and_downgrade(db_session):
    import importlib.util
    import uuid
    from pathlib import Path
    from sqlalchemy import text, inspect
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    migration_path=Path(__file__).resolve().parents[2]/'alembic/versions/c9214f_news_cache.py'
    spec=importlib.util.spec_from_file_location('news_migration',migration_path)
    migration=importlib.util.module_from_spec(spec);spec.loader.exec_module(migration)
    connection=db_session.connection()
    schema='news_test_'+uuid.uuid4().hex
    connection.execute(text(f'CREATE SCHEMA {schema}'))
    connection.execute(text(f'SET LOCAL search_path TO {schema}'))
    try:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            migration.upgrade()
            assert inspect(connection).has_table('news_articles')
            assert inspect(connection).has_table('news_sync_runs')
            migration.downgrade()
            assert not inspect(connection).has_table('news_articles')
    finally:
        connection.execute(text('SET LOCAL search_path TO public'))
        connection.execute(text(f'DROP SCHEMA {schema} CASCADE'))


def test_submission_commit_failure_removes_new_file(db_session, tmp_path, monkeypatch):
    from app.uploads import commit_submission
    file=tmp_path/'new-upload.png'
    file.write_bytes(b'new-image')
    unchanged=tmp_path/'existing.png'
    unchanged.write_bytes(b'existing-image')
    db_session.add(models.Region(name='must-be-rolled-back'))
    def fail():
        db_session.flush()
        raise RuntimeError('failed commit')
    monkeypatch.setattr(db_session,'commit',fail)
    with pytest.raises(RuntimeError):
        commit_submission(db_session,file)
    assert not file.exists()
    assert unchanged.read_bytes()==b'existing-image'
    assert db_session.query(models.Region).filter_by(name='must-be-rolled-back').count()==0


def test_swagger_single_bearer_and_envelope_controls(client, user_factory):
    schema=client.get('/openapi.json').json()
    schemes=schema['components']['securitySchemes']
    assert set(schemes)=={'HTTPBearer'}
    operation=schema['paths']['/admin/api-metrics']['get']
    assert operation['security']==[{'HTTPBearer':[]}]
    header=next(p for p in operation['parameters'] if p['name']=='X-API-Envelope')
    assert header['schema']['default']=='1'
    for status in ('401','403','404','422','500'):
        assert operation['responses'][status]['content']['application/json']['example']['success'] is False
    admin=user_factory(is_admin=True)
    headers={**auth(admin),'X-API-Envelope':'1'}
    result=client.get('/admin/api-metrics',headers=headers)
    assert result.status_code==200
    assert result.json()['success'] is True
    assert 'success_rate' in result.json()['data']
    denied=client.get('/admin/api-metrics',headers={'X-API-Envelope':'1'})
    assert denied.status_code==401 and denied.json()['success'] is False
    user=user_factory(email='swagger-member@example.test')
    forbidden=client.get('/admin/api-metrics',headers={**auth(user),'X-API-Envelope':'1'})
    assert forbidden.status_code==403 and forbidden.json()['success'] is False
