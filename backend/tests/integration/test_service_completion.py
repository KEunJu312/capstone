from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from types import SimpleNamespace
import pytest
from sqlalchemy.orm import Session
from app import models
from app.permissions import ROLE_PERMISSIONS, ALL_PERMISSIONS
from app.security import create_access_token


def auth(user):
    return {"Authorization": "Bearer " + create_access_token({"sub": str(user.id), "sv": user.session_version})}


@pytest.mark.parametrize("role", [*ROLE_PERMISSIONS, "ADMIN"])
def test_delegated_roles_allow_only_their_domain(client, db_session, user_factory, role):
    user = user_factory(is_admin=role == "ADMIN")
    if role != "ADMIN": user.staff_role = role
    db_session.flush()
    permissions = {"RESIDENT": set(), "MODERATOR": {"posts.moderate", "issues.manage", "notices.manage"},
        "COORDINATOR": {"activities.manage", "missions.manage"}, "SUPPORT": {"support.manage"},
        "ANALYST": {"analytics.read"}, "SHOP_MANAGER": {"shop.manage"},
        "ADMIN": {"posts.moderate", "issues.manage", "notices.manage", "activities.manage", "missions.manage", "support.manage", "analytics.read", "shop.manage", "roles.manage", "operations.manage"}}[role]
    for path, capability in [('/posts/admin/stats', 'posts.moderate'), ('/missions/admin/list', 'missions.manage'),
            ('/users/admin/certifications', 'activities.manage'), ('/support/admin/tickets', 'support.manage'),
            ('/admin/regional-interests', 'analytics.read'), ('/admin/roles', 'roles.manage'),
            ('/admin/operations', 'operations.manage'), ('/shop/sync-jobs/0', 'shop.manage')]:
        response = client.get(path, headers=auth(user))
        assert response.status_code == (404 if path.endswith('/0') else 200) if capability in permissions else response.status_code == 403
    for path, capability, body in [('/support/admin/notices', 'notices.manage', {'title':'공지', 'content':'내용', 'pinned':False}),
            ('/shop/products', 'shop.manage', {'name':'테스트 상품', 'description':'모의', 'price':10, 'category':'COUPON'})]:
        response = client.post(path, headers=auth(user), json=body)
        assert response.status_code < 300 if capability in permissions else response.status_code == 403
    info = client.get('/users/me', headers=auth(user)).json()
    assert info['role'] == role and set(info['permissions']) == permissions


def test_only_superadmin_assigns_roles_and_revokes_old_session(client, db_session, user_factory):
    admin = user_factory(email='role-admin@example.test', is_admin=True)
    staff = user_factory(email='staff@example.test'); staff.staff_role = 'MODERATOR'; db_session.flush()
    old = auth(staff)
    assert client.put(f'/admin/roles/{staff.id}', headers=old, json={'role':'ANALYST'}).status_code == 403
    assert client.put(f'/admin/roles/{staff.id}', headers=auth(admin), json={'role':'ADMIN'}).status_code == 422
    assert client.put(f'/admin/roles/{admin.id}', headers=auth(admin), json={'role':'RESIDENT'}).status_code == 409
    assert client.put(f'/admin/roles/{staff.id}', headers=auth(admin), json={'role':'ANALYST'}).status_code == 200
    assert client.get('/users/me', headers=old).status_code == 401
    assert db_session.query(models.RoleAudit).filter_by(target_id=staff.id).count() == 1
    assert not staff.is_admin


def article(db, query, suffix='1'):
    from app.services.news import normalize
    row = models.NewsArticle(**normalize({'title':'동네 소식', 'link':'https://example.test/'+suffix,
        'pubDate':'Mon, 02 Nov 2026 08:00:00 +0900'}, query, datetime.now(timezone.utc)))
    db.add(row); db.flush(); return row


def test_news_region_feedback_idempotency_and_consent_withdrawal(client, db_session, user_factory, monkeypatch):
    from app.services import news
    monkeypatch.setattr(news.requests, 'get', lambda *a, **k: pytest.fail('Reads must not call provider'))
    user = user_factory()
    city = article(db_session, '용인시')
    local = article(db_session, user.region.name+' 뉴스', '2')
    assert [r['id'] for r in client.get('/news?query=arbitrary').json()] == [city.id]
    assert [r['id'] for r in client.get('/news?query=용인시', headers=auth(user)).json()] == [local.id]
    assert client.put(f'/news/{local.id}/reaction', json={'reaction':'INTERESTED'}).status_code == 401
    assert client.put(f'/news/{city.id}/reaction', headers=auth(user), json={'reaction':'INTERESTED'}).status_code == 404
    payload = {'interests':['HOBBY','HOBBY'], 'analytics_opt_in':True}
    assert client.put('/users/me/interests', headers=auth(user), json=payload).json()['interests'] == ['HOBBY']
    for reaction in ['INTERESTED','INTERESTED','LESS']:
        assert client.put(f'/news/{local.id}/reaction', headers=auth(user), json={'reaction':reaction}).status_code == 200
    row = db_session.query(models.NewsFeedback).one()
    assert row.reaction == 'LESS' and row.analytics_allowed
    assert client.get('/news', headers=auth(user)).json()[0]['reaction'] == 'LESS'
    assert client.put('/users/me/interests', headers=auth(user), json=payload | {'analytics_opt_in':False}).status_code == 200
    db_session.refresh(row); assert not row.analytics_allowed
    assert client.delete(f'/news/{local.id}/reaction', headers=auth(user)).status_code == 204
    assert db_session.query(models.NewsFeedback).count() == 0


def test_analytics_suppresses_small_cells_and_exposes_no_accounts(client, db_session, user_factory, region):
    admin = user_factory(is_admin=True)
    people = [models.User(region_id=region.id, analytics_opt_in=True, interests=['HOBBY'] if i < 20 else ['FOOD']) for i in range(21)]
    db_session.add_all(people); db_session.flush()
    result = client.get('/admin/regional-interests', headers=auth(admin)).json()
    row = next(r for r in result['items'] if r['region'] == region.name)
    assert row['sample'] == 21
    assert next(t['count'] for t in row['topics'] if t['topic'] == 'HOBBY') == 20
    assert next(t['count'] for t in row['topics'] if t['topic'] == 'FOOD') is None
    assert not any(key in str(result) for key in ('user_id', 'email', 'nickname'))
    people[0].analytics_opt_in = False; db_session.flush()
    row = next(r for r in client.get('/admin/regional-interests', headers=auth(admin)).json()['items'] if r['region'] == region.name)
    assert next(t['count'] for t in row['topics'] if t['topic'] == 'HOBBY') is None


def test_pipeline_deduplicates_claims_recovers_and_bounds_retries(db_session):
    from app.services.pipeline import enqueue, claim, schedule
    a = enqueue(db_session, 'NEWS', 'unique')
    assert enqueue(db_session, 'NEWS', 'unique').id == a.id
    assert claim(db_session) == (a.id, 'NEWS', 1)
    assert claim(db_session) is None
    a.locked_until = datetime.utcnow()-timedelta(seconds=1); db_session.flush()
    assert claim(db_session) == (a.id, 'NEWS', 2)
    a.locked_until = datetime.utcnow()-timedelta(seconds=1); db_session.flush()
    assert claim(db_session) == (a.id, 'NEWS', 3)
    a.locked_until = datetime.utcnow()-timedelta(seconds=1); db_session.flush()
    assert claim(db_session) is None
    db_session.refresh(a); assert a.status == 'FAILED'
    when = datetime(2026, 11, 3, 9, tzinfo=ZoneInfo('Asia/Seoul'))
    schedule(db_session, when); schedule(db_session, when)
    assert db_session.query(models.PipelineJob).filter_by(job_key='news:2026-11-03').count() == 1


def test_manual_catalog_enqueues_without_contacting_provider(client, db_session, user_factory, monkeypatch):
    from app.routers import shop
    monkeypatch.setattr(shop, 'fetch_catalog', lambda *a: pytest.fail('Request thread must not fetch'))
    user = user_factory(); user.staff_role = 'SHOP_MANAGER'; db_session.flush()
    response = client.post('/shop/products/sync/coupons', headers=auth(user))
    assert response.status_code == 202
    status = client.get(f"/shop/sync-jobs/{response.json()['job_id']}", headers=auth(user)).json()
    assert status['status'] == 'PENDING'


def test_early_security_rejections_are_formatted_and_counted(client, user_factory):
    admin = user_factory(is_admin=True)
    response = client.post('/auth/login', headers={'Origin':'https://untrusted.example'}, json={})
    assert response.status_code == 403
    assert response.json()['request_id'] == response.headers['x-request-id']
    metrics = client.get('/admin/api-metrics', headers=auth(admin)).json()
    assert any(r['route'] == '/auth/login' and r['status'] == 403 for r in metrics['requests'])


def test_metric_flush_merges_without_storing_user_data(db_session, monkeypatch):
    from app.services import api_metrics
    connection = db_session.connection()
    monkeypatch.setattr(api_metrics, 'SessionLocal', lambda: Session(bind=connection, join_transaction_mode='create_savepoint'))
    buffer = api_metrics.MetricBuffer()
    buffer.add('GET', '/posts/{post_id}', 200, 5)
    buffer.add('GET', '/posts/{post_id}', 200, 15)
    buffer.flush(); buffer.add('GET', '/posts/{post_id}', 200, 10); buffer.flush()
    row = db_session.query(models.ApiMetric).one()
    assert (row.count, row.total_ms, row.max_ms) == (3, 30, 15)
    assert buffer.rows == {}


def test_reminders_are_opt_in_deduplicated_and_skip_blocked_and_checked(client, db_session, user_factory):
    from app.services.issue_reminders import send_reminders
    owner = user_factory(email='remind-owner@example.test')
    other = user_factory(email='remind-other@example.test')
    post = models.Post(title='현장', content='관찰', post_type='ISSUE', issue_status='PARTICIPATING', user_id=owner.id, region_id=owner.region_id)
    db_session.add(post); db_session.flush()
    row = models.IssueOutcome(post_id=post.id, user_id=owner.id, result='IMPROVED', action='정리', before='불편', after='개선',
        observed_on=datetime(2026,1,1).date(), next_check_on=datetime(2026,1,2).date())
    db_session.add(row); db_session.flush()
    assert send_reminders(db_session) == 0
    path = f'/posts/{post.id}/workspace/reminder'
    assert client.put(path, headers=auth(other), json={'enabled':True}).status_code == 200
    assert send_reminders(db_session) == 1
    assert send_reminders(db_session) == 0
    assert client.get('/community/me', headers=auth(other)).json()['followups'][0]['id'] == post.id
    db_session.add(models.UserPreference(owner_id=other.id, target_id=owner.id, blocked=True)); db_session.flush()
    assert client.get('/community/me', headers=auth(other)).json()['followups'] == []
    assert client.put(path, headers=auth(other), json={'enabled':False}).status_code == 200
    assert send_reminders(db_session) == 0


def test_submission_owner_only_and_text_validation(client, db_session, user_factory):
    owner = user_factory(email='submit-owner@example.test'); other = user_factory(email='submit-other@example.test')
    post = models.Post(title='건의', content='제안', user_id=owner.id, region_id=owner.region_id, post_type='ISSUE')
    db_session.add(post); db_session.flush()
    path = f'/posts/{post.id}/workspace/submissions'
    payload = {'stage':'SUBMITTED', 'agency':'용인시', 'recorded_on':'2026-01-01', 'summary':'별도 창구로 제출'}
    assert client.post(path, headers=auth(other), json=payload).status_code == 403
    assert client.post(path, headers=auth(owner), json=payload | {'summary':'<script>bad</script>'}).status_code == 422
    assert client.post(path, headers=auth(owner), json=payload).status_code == 201
    assert client.get(path, headers=auth(other)).json()['items'][0]['summary'] == payload['summary']


def test_followup_due_date_and_reviewed_disagreement_remain_auditable(client, db_session, user_factory):
    owner, positive, negative, reviewer = [user_factory(email=f'check-{i}@example.test') for i in range(4)]
    reviewer.staff_role = 'MODERATOR'; negative.staff_role = 'MODERATOR'
    post = models.Post(title='재발 확인', content='현장 기록', user_id=owner.id, region_id=owner.region_id, post_type='ISSUE', issue_status='PARTICIPATING')
    db_session.add(post); db_session.flush()
    path = f'/posts/{post.id}/workspace'
    payload = {'result':'IMPROVED','action':'정리','before':'불편','after':'개선','observed_on':'2026-01-01','next_check_on':'2026-01-09'}
    assert client.post(path+'/outcomes', headers=auth(owner), json=payload | {'evidence_url':'javascript:alert(1)'}).status_code == 422
    outcome_id = client.post(path+'/outcomes', headers=auth(owner), json=payload).json()['id']
    checkpath = path+f'/outcomes/{outcome_id}/check'
    assert client.put(checkpath, headers=auth(positive), json={'result':'IMPROVED','content':'직접 확인','observed_on':'2026-01-02'}).status_code == 200
    statuspath = f'/posts/{post.id}/status'
    assert client.patch(statuspath, headers=auth(reviewer), json={'status':'RESOLVED'}).status_code == 409
    assert client.put(checkpath, headers=auth(positive), json={'result':'IMPROVED','content':'예정일에 재확인','observed_on':'2026-01-09'}).status_code == 200
    negative_data = {'result':'RECURRED','content':'다시 발생 관찰','observed_on':'2026-01-09'}
    assert client.put(checkpath, headers=auth(negative), json=negative_data).status_code == 200
    check = db_session.query(models.IssueOutcomeCheck).filter_by(user_id=negative.id).one()
    reviewpath = path+f'/checks/{check.id}/review'
    review = {'status':'DISMISSED','note':'장소를 대조해 다른 위치의 기록으로 확인'}
    assert client.put(reviewpath, headers=auth(negative), json=review).status_code == 403
    assert client.patch(statuspath, headers=auth(reviewer), json={'status':'RESOLVED'}).status_code == 409
    assert client.put(reviewpath, headers=auth(reviewer), json=review).status_code == 200
    assert check.content == negative_data['content']
    assert client.patch(statuspath, headers=auth(reviewer), json={'status':'RESOLVED'}).status_code == 200
    assert client.put(checkpath, headers=auth(negative), json=negative_data | {'content':'정확한 장소에서 다시 관찰'}).status_code == 200
    db_session.refresh(check); db_session.refresh(post)
    assert check.review_status is None and post.issue_status == 'PARTICIPATING'


def test_private_activity_photos_allow_owner_and_coordinator_only(client, db_session, user_factory, tmp_path, monkeypatch):
    from PIL import Image
    import uuid
    owner, viewer = [user_factory(email=f'photo-{i}@example.test') for i in range(2)]
    vol = models.Volunteer(title='사진 활동', content='관찰', location='공원', capacity=2,
        start_date=datetime.utcnow(), end_date=datetime.utcnow()+timedelta(days=1), user_id=owner.id, region_id=owner.region_id)
    db_session.add(vol); db_session.flush()
    name = uuid.uuid4().hex+'.jpg'
    db_session.add(models.VolunteerCertification(volunteer_id=vol.id, user_id=owner.id, content='참여', image_url='/uploads/'+name))
    db_session.flush()
    monkeypatch.chdir(tmp_path); (tmp_path/'uploads').mkdir()
    Image.new('RGB',(5,5),'blue').save(tmp_path/'uploads'/name)
    path='/uploads/'+name
    assert client.get(path).status_code == 401
    assert client.get(path, headers=auth(owner)).status_code == 200
    for role, status in [('RESIDENT',404),('SUPPORT',404),('ANALYST',404),('COORDINATOR',200)]:
        viewer.staff_role=role; db_session.flush()
        assert client.get(path, headers=auth(viewer)).status_code == status


def test_pipeline_failure_retries_and_records_only_safe_error_code(db_session, monkeypatch, caplog):
    from app.services import pipeline
    connection = db_session.connection()
    monkeypatch.setattr(pipeline, 'SessionLocal', lambda: Session(bind=connection, join_transaction_mode='create_savepoint'))
    def fail(kind): raise OSError('sensitive-provider-value-must-not-be-logged')
    monkeypatch.setattr(pipeline, 'perform', fail)
    job = pipeline.enqueue(db_session, 'NEWS', 'failure-test')
    for attempt in range(1,4):
        assert pipeline.run_one()
        db_session.refresh(job)
        assert job.attempts == attempt and job.error_code == 'OSError'
        assert job.status == ('FAILED' if attempt == 3 else 'PENDING')
        if attempt < 3:
            assert not pipeline.run_one()
            job.available_at = datetime.utcnow()-timedelta(seconds=1); db_session.flush()
    assert not pipeline.run_one()
    assert 'sensitive-provider-value' not in caplog.text


def test_account_deletion_removes_new_personal_data(db_session, user_factory):
    from app.services.accounts import delete_account
    user = user_factory(); article_row = article(db_session, '용인시')
    post = models.Post(title='제안',content='기록',user_id=user.id,region_id=user.region_id,post_type='ISSUE')
    db_session.add(post); db_session.flush()
    db_session.add_all([models.NewsFeedback(article_id=article_row.id,user_id=user.id,region_id=user.region_id,reaction='LESS'),
        models.IssueSubmission(post_id=post.id,user_id=user.id,stage='SUBMITTED',agency='시청',recorded_on=datetime.utcnow().date(),summary='직접 기록'),
        models.RoleAudit(actor_id=user.id,target_id=user.id,previous_role='RESIDENT',new_role='ANALYST')])
    db_session.flush(); user_id=user.id
    delete_account(db_session,user_id)
    assert db_session.query(models.NewsFeedback).count() == 0
    assert db_session.query(models.IssueSubmission).count() == 0
    audit=db_session.query(models.RoleAudit).one(); db_session.refresh(audit)
    assert audit.actor_id is None and audit.target_id is None


def test_uploaded_post_photo_is_readable_by_another_account_and_cannot_be_deleted_by_it(client, db_session, user_factory, tmp_path, monkeypatch):
    from PIL import Image
    import io
    owner=user_factory(email='upload-owner@example.test'); viewer=user_factory(email='upload-viewer@example.test')
    monkeypatch.chdir(tmp_path)
    buffer=io.BytesIO(); Image.new('RGB',(12,8),'green').save(buffer,format='PNG')
    response=client.post('/posts/with-image',headers=auth(owner),data={'title':'동네 풍경','content':'산책 사진'},files={'file':('photo.png',buffer.getvalue(),'image/png')})
    assert response.status_code == 200
    post=response.json()
    public=client.get(post['image_url'],headers=auth(viewer))
    assert public.status_code == 200
    assert Image.open(io.BytesIO(public.content)).size == (12,8)
    assert client.delete(f"/posts/{post['id']}",headers=auth(viewer)).status_code == 403
    assert client.delete(f"/posts/{post['id']}",headers=auth(owner)).status_code == 204
    assert client.get(post['image_url']).status_code == 404


def test_rate_limit_errors_keep_cors_headers_and_json_contract(client, monkeypatch):
    import os
    from app.main import app
    for _ in range(20): app.state.request_limiter.check(('testclient','auth'),20)
    origin=os.getenv('FRONTEND_URL','http://localhost:3000').rstrip('/')
    response=client.post('/auth/login',headers={'Origin':origin},json={})
    assert response.status_code == 429
    assert response.headers['access-control-allow-origin'] == origin
    assert response.json()['request_id'] == response.headers['x-request-id']
