"""Synthetic provider data; real isolated PostgreSQL and API authorization."""
from datetime import datetime, timedelta, timezone
from io import BytesIO
from email.utils import format_datetime
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import pytest
from sqlalchemy.orm import Session
from app import models
from app.security import create_access_token
from app.services import news


def auth(user):
    return {'Authorization': 'Bearer ' + create_access_token({'sub': str(user.id)})}


def article(db, query='용인시', suffix='city'):
    row = models.NewsArticle(**news.normalize({'title': '시민 문화 소식', 'description': '<b>짧은</b> &amp; 요약',
        'link': 'https://example.test/' + suffix, 'pubDate': format_datetime(datetime.now(timezone.utc)-timedelta(hours=1))}, query, datetime.now(timezone.utc)))
    db.add(row); db.flush(); return row


def test_city_home_district_board_and_cross_region_reactions(client, db_session, user_factory, monkeypatch):
    monkeypatch.setattr(news.requests, 'get', lambda *a, **k: pytest.fail('Reads cannot call provider'))
    user = user_factory()
    rows = [article(db_session, query, f'{i}-{j}') for i, query in enumerate(news.configured_queries()) for j in range(3)]
    assert {r['region'] for r in client.get('/news', headers=auth(user)).json()} == {'용인시'}
    result = client.get('/news/board?district=수지구', headers=auth(user)).json()['items']
    assert len(result) == 6 and {r['region'] for r in result} == {'용인시', '수지구'}
    assert len(client.get('/news/board').json()['items']) == 12
    assert client.get('/news/board?district=서울').status_code == 422
    target = rows[-1]
    assert client.put(f'/news/{target.id}/reaction', json={'reaction':'LIKE'}).status_code == 401
    for reaction in ('LIKE', 'LIKE'):
        assert client.put(f'/news/{target.id}/reaction', headers=auth(user), json={'reaction':reaction}).status_code == 200
    assert db_session.query(models.NewsFeedback).count() == 1
    result = next(r for r in client.get('/news/board', headers=auth(user)).json()['items'] if r['id'] == target.id)
    assert (result['like_count'], result['reaction']) == (1, 'LIKE')
    assert 'dislike_count' not in result
    assert client.put(f'/news/{target.id}/reaction', headers=auth(user), json={'reaction':'DISLIKE'}).status_code == 422
    assert client.put(f'/news/{target.id}/reaction', headers=auth(user), json={'reaction':'INTERESTED'}).status_code == 422
    assert client.delete(f'/news/{target.id}/reaction', headers=auth(user)).status_code == 204
    assert client.get('/users/me/interests', headers=auth(user)).status_code == 404
    assert client.post('/news', headers=auth(user), json={'title':'직접 작성'}).status_code == 405


@pytest.mark.parametrize('kind', ['posts', 'news', 'volunteers'])
def test_one_level_replies_cross_region_pagination_and_deletion(client, db_session, user_factory, kind):
    author = user_factory(email='author@example.test', nickname='작성 이웃')
    author.profile_image_url = '/uploads/profile_' + 'a'*32 + '.jpg'
    other = user_factory(email='other@example.test', nickname='다른 지역 이웃')
    region = models.Region(name='경기도 용인시 수지구'); db_session.add(region); db_session.flush()
    other.region_id = other.residence_region_id = region.id; db_session.flush()
    if kind == 'posts':
        item = models.Post(title='의견', content='본문 유지', user_id=author.id, region_id=author.region_id, post_type='GENERAL')
    elif kind == 'news':
        item = article(db_session)
    else:
        item = models.Volunteer(title='활동', content='내용', location='공원', capacity=10,
            start_date=datetime.utcnow()+timedelta(days=1), end_date=datetime.utcnow()+timedelta(days=2), user_id=author.id, region_id=author.region_id)
    db_session.add(item); db_session.flush()
    path = f'/{kind}/{item.id}'
    roots = [client.post(path+'/comments', headers=auth(author), json={'content':f'댓글 {i}'}).json() for i in range(7)]
    assert 'id' in roots[0], roots[0]
    assert roots[0]['author_profile_image_url'] == author.profile_image_url
    root = roots[0]['id']
    response = client.post(path+'/comments', headers=auth(other), json={'content':'함께 살펴볼게요', 'parent_id':root})
    assert response.status_code == 200, response.text
    reply = response.json()
    assert reply['reply_to'] == '작성 이웃' and reply['parent_id'] == root
    assert client.post(path+'/comments', headers=auth(other), json={'content':'삼중 답글', 'parent_id':reply['id']}).status_code == 422
    assert client.post(path+'/comments', headers=auth(other), json={'content':'잘못된 대상', 'parent_id':999999}).status_code == 404
    assert client.post(path+'/comments', headers=auth(other), json={'content':'x'*1001}).status_code == 422
    assert client.post(path+'/comments', headers=auth(other), json={'content':'   '}).status_code == 422
    first = client.get(path+'/comment-page?page=1', headers=auth(other)).json()
    second = client.get(path+'/comment-page?page=2', headers=auth(other)).json()
    assert first['total'] == 8 and first['total_pages'] == 2 and len(first['items']) == 6
    assert len(second['items']) == 2
    assert [r['id'] for r in first['items'][:3]] == [root, reply['id'], roots[1]['id']]
    focused=client.get(path+'/comment-page',headers=auth(other),params={'page':2,'focus_id':reply['id']}).json()
    assert focused['current_page']==1 and focused['items'][1]['parent_id']==root
    assert not ({r['id'] for r in first['items']} & {r['id'] for r in second['items']})
    for i in range(5):
        latest=client.post(path+'/comments',headers=auth(other),json={'content':f'경계 답글 {i}','parent_id':root}).json()
    focused=client.get(path+'/comment-page',headers=auth(other),params={'focus_id':latest['id']}).json()
    assert focused['current_page']==2 and focused['items'][0]['id']==latest['id']
    assert client.get(path+'/comment-page',params={'focus_id':0}).status_code==422
    delete = f'/posts/comments/{root}' if kind == 'posts' else path+f'/comments/{root}'
    assert client.delete(delete, headers=auth(other)).status_code == 403
    assert client.delete(delete, headers=auth(author)).status_code == 204
    deleted = client.get(path+'/comment-page', headers=auth(other)).json()['items'][0]
    assert deleted['deleted'] and deleted['author_profile_image_url'] is None
    assert client.get(path+'/comment-page', headers=auth(other)).json()['items'][1]['reply_to'] == '삭제된 댓글'
    assert client.post(path+'/comments', headers=auth(other), json={'content':'삭제 후 답글', 'parent_id':root}).status_code == 404
    if kind == 'posts':
        assert client.post(path+'/like', headers=auth(other)).status_code == 200
        assert client.post(path+'/follow', headers=auth(other)).status_code == 200


def test_anonymous_reply_does_not_disclose_parent_account(client, db_session, user_factory):
    user = user_factory(nickname='비공개 작성자')
    user.profile_image_url = '/uploads/profile_' + 'b'*32 + '.png'
    post = models.Post(title='익명', content='글', user_id=user.id, region_id=user.region_id, post_type='GENERAL')
    db_session.add(post); db_session.flush()
    root = client.post(f'/posts/{post.id}/comments', headers=auth(user), json={'content':'익명 원댓글', 'is_anonymous':True}).json()
    result = client.post(f'/posts/{post.id}/comments', headers=auth(user), json={'content':'답글', 'parent_id':root['id']}).json()
    assert root['user_id'] is None and root['author_profile_image_url'] is None and result['reply_to'] == '익명 주민'
    page = client.get(f'/posts/{post.id}/comment-page').json()
    assert page['items'][0]['user_id'] is None and page['items'][0]['author_profile_image_url'] is None
    elsewhere = models.Post(title='다른 글', content='내용', user_id=user.id, region_id=user.region_id, post_type='GENERAL')
    db_session.add(elsewhere); db_session.flush()
    assert client.post(f'/posts/{elsewhere.id}/comments', headers=auth(user), json={'content':'다른 글에 연결 시도', 'parent_id':root['id']}).status_code == 404
    assert client.get(f'/posts/{elsewhere.id}/comment-page',params={'focus_id':root['id']}).json()['items']==[]


def test_rotation_archives_totals_erases_individuals_and_preserves_failed_edition(db_session, user_factory, monkeypatch):
    user = user_factory()
    old = article(db_session); old.edition_date -= timedelta(days=1); old.published_at -= timedelta(days=1); old_id = old.id
    db_session.add(models.NewsFeedback(article_id=old.id, user_id=user.id, region_id=user.region_id, reaction='LIKE'))
    db_session.add(models.NewsComment(article_id=old.id, user_id=user.id, region_id=user.region_id, content='집계에 저장하지 않을 원문'))
    db_session.flush()
    connection = db_session.connection()
    monkeypatch.setattr(news, 'SessionLocal', lambda: Session(bind=connection, join_transaction_mode='create_savepoint'))
    monkeypatch.setenv('NAVER_NEWS_CLIENT_ID', 'test-only'); monkeypatch.setenv('NAVER_NEWS_CLIENT_SECRET', 'test-only')
    monkeypatch.setattr(news.requests, 'get', lambda *a, **k: (_ for _ in ()).throw(news.requests.Timeout()))
    with pytest.raises(news.requests.Timeout): news.collect_news()
    assert db_session.query(models.NewsComment).count() == 1 and db_session.query(models.NewsArticle).count() == 1
    class Provider:
        def __init__(self, query): self.query = query
        def raise_for_status(self): pass
        def json(self):
            return {'items': [{'title':f'{self.query} 기사 {i}', 'description':'<b>요약</b>', 'link':f'https://example.test/{news.source_region(self.query)}/{i}', 'pubDate':format_datetime(datetime.now(timezone.utc)-timedelta(hours=1))} for i in range(5)]}
    monkeypatch.setattr(news.requests, 'get', lambda *a, **k: Provider(k['params']['query']))
    assert news.collect_news()['upserted'] == 12
    assert db_session.query(models.NewsArticle).filter_by(id=old_id).count() == 0
    assert db_session.query(models.NewsComment).count() == db_session.query(models.NewsFeedback).count() == 0
    stats = db_session.query(models.NewsDailyStat).all()
    assert len(stats) == 2
    assert next(s for s in stats if s.participant_region == '전체').likes == 1
    local = next(s for s in stats if s.participant_region != '전체')
    assert local.likes is local.comments is local.participants is None
    assert news.collect_news(force=True)['status'] == 'already_completed'


def test_archive_threshold_export_numeric_cells_and_no_personal_data(client, db_session, user_factory, region):
    admin = user_factory(is_admin=True)
    item = article(db_session); item.title = '=HYPERLINK("https://example.test")'
    people = [models.User(region_id=region.id, nickname=f'비공개{i}') for i in range(21)]
    db_session.add_all(people); db_session.flush()
    for i, person in enumerate(people):
        db_session.add(models.NewsFeedback(article_id=item.id, user_id=person.id, region_id=region.id, reaction='LIKE' if i < 20 else 'DISLIKE'))
    db_session.flush(); news.archive_edition(db_session, [item]); db_session.flush()
    response = client.get('/admin/news/analytics', headers=auth(admin))
    local = next(r for r in response.json()['items'] if r['participant_region'] != '전체')
    assert local['likes'] == 20 and 'dislikes' not in local and local['participants'] == 21
    assert all(word not in response.text for word in ('user_id', 'email', '비공개', 'content'))
    export = client.get('/admin/news/analytics/export', headers=auth(admin))
    assert export.status_code == 200
    with ZipFile(BytesIO(export.content)) as book:
        sheet = ET.fromstring(book.read('xl/worksheets/sheet1.xml'))
        ns = {'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        assert not sheet.findall('.//s:f', ns)
        assert sheet.findall('.//s:c[@t="n"]', ns)
        assert '비공개' not in book.read('xl/worksheets/sheet1.xml').decode()
    assert client.get('/admin/news/analytics/export').status_code == 401
    assert client.get('/admin/news/analytics?start=2026-11-03&end=2025-01-01', headers=auth(admin)).status_code == 422


def test_maintenance_caps_failed_provider_retention_without_external_calls(db_session, user_factory, monkeypatch):
    from app.services import pipeline, withdrawals, issue_reminders
    from app import scheduler
    user = user_factory(); old = article(db_session)
    old.published_at -= timedelta(days=31); old.fetched_at -= timedelta(days=31); old.edition_date -= timedelta(days=31)
    db_session.add(models.NewsComment(article_id=old.id, user_id=user.id, region_id=user.region_id, content='보관기간 종료'))
    db_session.flush()
    connection = db_session.connection()
    monkeypatch.setattr(pipeline, 'SessionLocal', lambda: Session(bind=connection, join_transaction_mode='create_savepoint'))
    monkeypatch.setattr(scheduler, 'process_expired_volunteers', lambda: None)
    monkeypatch.setattr(withdrawals, 'refresh_report', lambda db: None)
    monkeypatch.setattr(issue_reminders, 'send_reminders', lambda db: 0)
    assert pipeline.perform('MAINTENANCE') == 0
    assert db_session.query(models.NewsArticle).count() == db_session.query(models.NewsComment).count() == 0
    assert db_session.query(models.NewsDailyStat).filter_by(participant_region='전체').one().comments == 1


def test_news_search_combines_region_literal_text_and_expiry(client, db_session, user_factory, monkeypatch):
    monkeypatch.setattr(news.requests, 'get', lambda *a, **k: pytest.fail('Search must only read the database'))
    city = article(db_session); city.title = '공원 100% 개선'; city.description = '안전한 산책'
    district = article(db_session, news.configured_queries()[2], 'suji'); district.title = '수지구 산책'
    other = article(db_session, news.configured_queries()[1], 'giheung'); other.title = '기흥구 산책'
    expired = article(db_session, suffix='expired'); expired.published_at -= timedelta(days=1)
    future = article(db_session, suffix='future'); future.published_at += timedelta(days=1)
    db_session.flush()
    result = client.get('/news/board', params={'district':'수지구','search':'  산책  '}).json()
    assert {r['id'] for r in result['items']} == {city.id, district.id}
    assert [r['id'] for r in client.get('/news/board', params={'search':'%'}).json()['items']] == [city.id]
    assert client.get('/news/board', params={'search':'_'}).json()['items'] == []
    empty = client.get('/news/board', params={'search':'없는 검색어'}).json()
    assert empty['items'] == [] and empty['edition_date'] == city.edition_date.isoformat() and not empty['delayed']
    assert client.get('/news/board', params={'search':'x'*101}).status_code == 422
    assert [r['id'] for r in client.get('/news').json()] == [city.id]
    user = user_factory()
    assert client.get(f'/news/{expired.id}/comment-page').status_code == 404
    assert client.put(f'/news/{expired.id}/reaction', headers=auth(user), json={'reaction':'LIKE'}).status_code == 404


@pytest.mark.parametrize('empty', [False, True])
def test_incremental_window_dedup_and_empty_day_idempotence(db_session, monkeypatch, empty):
    now = datetime(2026, 11, 9, 0, 0, tzinfo=timezone.utc)
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None): return now
    monkeypatch.setattr(news, 'datetime', Clock)
    connection = db_session.connection()
    monkeypatch.setattr(news, 'SessionLocal', lambda: Session(bind=connection, join_transaction_mode='create_savepoint'))
    monkeypatch.setenv('NAVER_NEWS_CLIENT_ID','test-only'); monkeypatch.setenv('NAVER_NEWS_CLIENT_SECRET','test-only')
    previous = now-timedelta(hours=23)
    db_session.add(models.NewsSyncRun(run_date='2026-11-08',completed_at=previous)); db_session.flush()
    calls = []
    class Provider:
        def raise_for_status(self): pass
        def json(self):
            offsets = [25, 23, 22, 1, -1] if not empty else []
            return {'items':[{'title':f'시민 소식 {hours}', 'link':f'https://example.test/{hours}',
                'pubDate':format_datetime(now-timedelta(hours=hours))} for hours in offsets]}
    def fetch(*args, **kwargs):
        calls.append(kwargs['params']); return Provider()
    monkeypatch.setattr(news.requests,'get',fetch)
    assert news.collect_news()['upserted'] == (0 if empty else 2)
    rows = db_session.query(models.NewsArticle).all()
    assert len({r.link_hash for r in rows}) == len(rows)
    assert all(previous < r.published_at <= now for r in rows)
    assert news.collect_news(force=True)['status'] == 'already_completed'
    assert len(calls) == 4 and all(p['sort'] == 'date' for p in calls)
    assert db_session.get(models.NewsSyncRun,'2026-11-09') is not None


def test_hourly_expiry_archives_once_and_preserves_current_conversations(db_session, user_factory, monkeypatch):
    from app.services import pipeline
    now = datetime.now(timezone.utc)
    user = user_factory()
    old = article(db_session, suffix='old'); old.published_at = now-timedelta(hours=25)
    current = article(db_session, suffix='current')
    for row in (old,current):
        db_session.add(models.NewsComment(article_id=row.id,user_id=user.id,region_id=user.region_id,content='집계 전용 댓글'))
    db_session.flush()
    connection = db_session.connection()
    monkeypatch.setattr(pipeline,'SessionLocal',lambda:Session(bind=connection,join_transaction_mode='create_savepoint'))
    monkeypatch.setattr(news.requests,'get',lambda *a,**k:pytest.fail('Cleanup cannot call provider'))
    assert pipeline.perform('NEWS_CLEANUP') == 1
    assert pipeline.perform('NEWS_CLEANUP') == 0
    assert db_session.query(models.NewsComment).filter_by(article_id=current.id).count() == 1
    assert db_session.query(models.NewsComment).filter_by(article_id=old.id).count() == 0
    assert db_session.query(models.NewsDailyStat).filter_by(link_hash=old.link_hash,participant_region='전체').one().comments == 1
    assert db_session.query(models.NewsDailyStat).filter_by(link_hash=current.link_hash).count() == 0


def test_missing_regional_news_can_be_filled_without_replacing_conversations(db_session, user_factory, monkeypatch):
    from collections import Counter
    now = datetime.now(timezone.utc)
    user = user_factory()
    existing = article(db_session)
    comment = models.NewsComment(article_id=existing.id, user_id=user.id, region_id=user.region_id, content='보존할 댓글')
    db_session.add(comment)
    run = models.NewsSyncRun(run_date=now.astimezone(news.ZoneInfo('Asia/Seoul')).date().isoformat(), completed_at=now-timedelta(hours=1))
    db_session.add(run); db_session.flush()
    completed_at = run.completed_at
    connection = db_session.connection()
    monkeypatch.setattr(news, 'SessionLocal', lambda: Session(bind=connection, join_transaction_mode='create_savepoint'))
    monkeypatch.setenv('NAVER_NEWS_CLIENT_ID', 'test-only'); monkeypatch.setenv('NAVER_NEWS_CLIENT_SECRET', 'test-only')
    calls = []
    class Provider:
        def __init__(self, query): self.query = query
        def raise_for_status(self): pass
        def json(self):
            return {'items': [{'title': f'{self.query} 소식{i}', 'link': f'https://example.test/{self.query}/{i}',
                'pubDate': format_datetime(now-timedelta(hours=2))} for i in range(5)]}
    def fetch(*args, **kwargs):
        calls.append(kwargs['params']); return Provider(kwargs['params']['query'])
    monkeypatch.setattr(news.requests, 'get', fetch)
    assert news.collect_news()['status'] == 'already_completed'
    assert news.collect_news(fill_missing=True)['upserted'] == 11
    rows = db_session.query(models.NewsArticle).all()
    assert Counter(r.query for r in rows) == {q: 3 for q in news.configured_queries()}
    assert len({r.link_hash for r in rows}) == 12
    assert db_session.get(models.NewsComment, comment.id).content == '보존할 댓글'
    db_session.refresh(run)
    assert run.completed_at == completed_at
    assert {c['query'] for c in calls} == {'용인시', '용인 기흥구', '용인 수지구', '용인 처인구'}
    assert all(c['display'] == 100 for c in calls)
    assert news.collect_news(fill_missing=True)['upserted'] == 0


def test_collection_starts_at_eight_kst_and_cleanup_runs_hourly(db_session):
    from app.services.pipeline import schedule
    from zoneinfo import ZoneInfo
    before = datetime(2026,11,9,7,59,tzinfo=ZoneInfo('Asia/Seoul'))
    schedule(db_session,before)
    assert db_session.query(models.PipelineJob).filter_by(kind='NEWS').count() == 0
    after = before.replace(hour=8,minute=0)
    schedule(db_session,after); schedule(db_session,after.replace(minute=1))
    assert db_session.query(models.PipelineJob).filter_by(kind='NEWS').count() == 1
    assert db_session.query(models.PipelineJob).filter_by(kind='NEWS_CLEANUP').count() == 2
