from datetime import datetime, timedelta
import pytest
from sqlalchemy import event
from app import models as m
from app.security import create_access_token


def auth(user, key=None):
    headers={'Authorization':'Bearer '+create_access_token({'sub':str(user.id)})}
    if key: headers['Idempotency-Key']=key
    return headers


@pytest.mark.parametrize('changes',[
    {'email':'invalid-email'}, {'password':'short'}, {'password':'가'*25},
    {'nickname':' '}, {'region_id':0}])
def test_signup_validation(client, region, changes):
    data={'email':'valid@example.test','password':'Valid-pass-123!','nickname':'정상주민','region_id':region.id}
    response=client.post('/auth/signup',json={**data,**changes})
    assert response.status_code==422 and response.json()['success'] is False
    assert 'Valid-pass-123!' not in response.text


def test_email_normalization_and_duplicate_case(client, region, signup_consent):
    payload={'email':'  MixedCase@Example.Test  ','password':'Valid-pass-123!','nickname':'정상주민','region_id':region.id}
    created=client.post('/auth/signup',json={**payload,**signup_consent(payload['email'])})
    assert created.status_code==201 and created.json()['email']=='mixedcase@example.test'
    assert client.post('/auth/signup',json={**payload,'email':'MIXEDCASE@example.test',**signup_consent(payload['email'])}).status_code==409

    assert client.post('/auth/login',json={'email':'MIXEDCASE@EXAMPLE.TEST','password':payload['password']}).status_code==200


def test_withdrawal_deletes_related_data_but_keeps_other_accounts(client,db_session,user_factory,monkeypatch,tmp_path):
    from app.services import withdrawals
    monkeypatch.setattr(withdrawals, 'REPORT', tmp_path/'withdrawals.xlsx')
    owner=user_factory(is_admin=True)
    other=user_factory(email='remaining@example.test')
    post=m.Post(user_id=owner.id,region_id=owner.region_id,title='삭제할 글',content='내용')
    vol=m.Volunteer(user_id=owner.id,region_id=owner.region_id,title='삭제할 활동',content='내용',
        location='동네',capacity=10,start_date=datetime.utcnow(),end_date=datetime.utcnow()+timedelta(days=1))
    mission=m.DailyMission(title='미션',description='내용',mission_date='2026-10-27')
    product=m.Product(name='상품',description='설명',price=10,is_active=True)
    db_session.add_all([post,vol,mission,product]);db_session.flush()
    rows=[m.Comment(user_id=other.id,post_id=post.id,content='다른 주민의 댓글'),
          m.PostLike(user_id=other.id,post_id=post.id),
          m.IssueHistory(post_id=post.id,status='REVIEW'),
          m.IssueFollow(user_id=other.id,post_id=post.id),
          m.Report(user_id=other.id,post_id=post.id,reason='신고'),
          m.VolunteerApplication(user_id=other.id,volunteer_id=vol.id),
          m.VolunteerCertification(user_id=other.id,volunteer_id=vol.id,content='인증'),
          m.PointHistory(user_id=owner.id,amount=10,description='기록'),
          m.PointLog(user_id=owner.id,amount=10,description='유지할 합계'),
          m.Purchase(user_id=owner.id,product_id=product.id,total_amount=10,remaining_balance=10),
          m.MissionVerification(user_id=other.id,mission_id=mission.id,mission_date=mission.mission_date,
              photo_url='/test.png',reviewed_by=owner.id,status='APPROVED')]
    db_session.add_all(rows);db_session.flush()
    retained_activity=m.Volunteer(user_id=other.id,region_id=other.region_id,title='남길 활동',content='내용',
        location='동네',capacity=10,start_date=datetime.utcnow(),end_date=datetime.utcnow()+timedelta(days=1),issue_id=post.id)
    db_session.add(retained_activity);db_session.flush()
    retained_id=retained_activity.id
    log_id=rows[-3].id  # PointLog
    verification_id=rows[-1].id
    owner_id, other_id, post_id,vol_id=owner.id,other.id,post.id,vol.id
    result=client.request('DELETE','/users/me',headers=auth(owner),json={'reason':'NOT_USING','acknowledged':True,'confirmation':'탈퇴'})
    assert result.status_code==200
    assert db_session.get(m.User,owner_id) is None
    assert db_session.get(m.User,other_id) is not None
    assert db_session.query(m.Comment).filter_by(post_id=post_id).count()==0
    assert db_session.query(m.VolunteerCertification).filter_by(volunteer_id=vol_id).count()==0
    db_session.expire_all()
    assert db_session.get(m.Volunteer,retained_id).issue_id is None
    assert db_session.get(m.MissionVerification,verification_id).reviewed_by is None
    assert db_session.get(m.PointLog,log_id).user_id is None


def test_no_duplicate_user_routes(client):
    from app.main import app
    from fastapi.routing import iter_route_contexts
    routes = list(iter_route_contexts(app.routes))
    for method,path in [('PATCH','/users/me/nickname'),('DELETE','/users/me')]:
        assert len([r for r in routes if getattr(r,'path',None)==path and method in getattr(r,'methods',set())])==1


def test_post_and_activity_lists_have_bounded_selects(client,db_session,user_factory):
    user=user_factory()
    for i in range(12):
        db_session.add(m.Post(user_id=user.id,region_id=user.region_id,title=f'목록{i}',content='내용'))
        db_session.add(m.Volunteer(user_id=user.id,region_id=user.region_id,title=f'활동{i}',content='내용',
            location='동네',capacity=10,start_date=datetime.utcnow(),end_date=datetime.utcnow()+timedelta(days=1)))
    db_session.flush()
    statements=[]
    def capture(conn,cursor,statement,parameters,context,executemany):
        if statement.lstrip().upper().startswith('SELECT'): statements.append(statement)
    connection=db_session.connection()
    event.listen(connection,'before_cursor_execute',capture)
    try:
        counts=[]
        for size in (1,10):
            statements.clear()
            assert client.get('/posts',params={'region_id':user.region_id,'page_size':size}).status_code==200
            counts.append(len(statements))

            statements.clear()
            result=client.get('/volunteers',params={'region_id':user.region_id,'limit':size})
            assert result.status_code==200
            assert len(statements)<=3
            assert all(x['app_count']==0 for x in result.json()['items'])
        assert counts[0] == counts[1] and counts[0] <= 5
    finally:
        event.remove(connection,'before_cursor_execute',capture)


def test_priority_migration_upgrade_repeat_and_downgrade(db_session):
    import importlib.util
    import uuid
    from pathlib import Path
    from sqlalchemy import text, inspect
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    path=Path(__file__).resolve().parents[2]/'alembic/versions/d172b_priority_hardening.py'
    spec=importlib.util.spec_from_file_location('priority_migration',path)
    migration=importlib.util.module_from_spec(spec);spec.loader.exec_module(migration)
    connection=db_session.connection()
    schema='priority_test_'+uuid.uuid4().hex
    connection.execute(text(f'CREATE SCHEMA {schema}'))
    connection.execute(text(f'SET LOCAL search_path TO {schema}'))
    connection.execute(text('CREATE TABLE users (id INTEGER PRIMARY KEY)'))
    try:
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            migration.upgrade()
            assert inspect(connection).has_table('auth_grants')
            assert inspect(connection).has_table('idempotency_records')
            migration.downgrade()
            assert not inspect(connection).has_table('auth_grants')
    finally:
        connection.execute(text('SET LOCAL search_path TO public'))
        connection.execute(text(f'DROP SCHEMA {schema} CASCADE'))


def test_activity_aggregate_counts_each_application(client,db_session,user_factory):
    host=user_factory()
    applicant=user_factory(email='applicant-count@example.test')
    activity=m.Volunteer(user_id=host.id,region_id=host.region_id,title='집계',content='내용',
        location='동네',capacity=10,start_date=datetime.utcnow(),end_date=datetime.utcnow()+timedelta(days=1))
    db_session.add(activity);db_session.flush()
    db_session.add(m.VolunteerApplication(user_id=applicant.id,volunteer_id=activity.id));db_session.flush()
    result=client.get('/volunteers',params={'region_id':host.region_id}).json()
    assert next(v for v in result['items'] if v['id']==activity.id)['app_count']==1


def test_legacy_case_collisions_are_not_silently_merged(client,user_factory):
    user_factory(email='legacy@example.test')
    user_factory(email='LEGACY@EXAMPLE.TEST')
    result=client.post('/auth/login',json={'email':'legacy@example.test','password':'Test-password-123!'})
    assert result.status_code==409
    assert 'access_token' not in result.text
