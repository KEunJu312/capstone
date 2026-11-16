from datetime import datetime, timedelta, timezone
import pytest
from app import models
from app.routers import volunteers
from app.services import participation_rewards, certification_policy
from tests.integration.test_activity_reports import auth, report_setup
from tests.integration.test_concurrent_points import committed_rows, committed_reviewer


@pytest.fixture
def timed(report_setup, db_session, monkeypatch):
    host, user, admin, vol = report_setup
    clock = [datetime(2026, 11, 16, 0)]
    for module in [participation_rewards, certification_policy, volunteers]:
        monkeypatch.setattr(module, "utc_now", lambda: clock[0])
    vol.activity_type="COMMUNITY";vol.reward_policy="TIME_V2";vol.reward_point=150;vol.capacity=0
    vol.expected_minutes=30;vol.start_date=clock[0]+timedelta(days=1);vol.end_date=vol.start_date+timedelta(hours=8)
    db_session.commit()
    return host,user,admin,vol,clock


def report_data(vol,minutes=60,breaks=0):
    return dict(content="활동 결과 확인",activity_started_at=vol.start_date.replace(tzinfo=timezone.utc).isoformat(),
        activity_ended_at=(vol.start_date+timedelta(minutes=minutes+breaks)).replace(tzinfo=timezone.utc).isoformat(),break_minutes=breaks)


@pytest.mark.parametrize("minutes,points",[(1,0),(29,0),(30,50),(119,50),(120,100),(239,100),(240,150),(480,150)])
def test_actual_minutes_boundaries_and_single_payment(client,db_session,timed,minutes,points):
    host,_,admin,vol,clock=timed;clock[0]=vol.end_date+timedelta(minutes=1)
    assert client.post(f"/volunteers/{vol.id}/certifications",headers=auth(host),data=report_data(vol,minutes)).status_code==200
    cert=db_session.query(models.VolunteerCertification).one()
    path=f"/volunteers/certifications/{cert.id}/approve?revision=1&time_verified=true"
    result=client.post(path,headers=auth(admin));assert result.status_code==200,result.text
    db_session.refresh(host);assert host.total_point==points and cert.awarded_points==points
    assert client.post(path,headers=auth(admin)).status_code==400
    assert db_session.query(models.PointHistory).filter_by(user_id=host.id).count()==int(points>0)
    assert client.get(f"/volunteers/{vol.id}").json()['paid_points']==points
    assert next(v for v in client.get('/volunteers').json()['items'] if v['id']==vol.id)['paid_points']==points


def registration(vol,**changes):
    return dict(title='혼자 하는 활동',content='공동 공간 정리',location='공원',capacity=0,expected_minutes=30,
        start_date=vol.start_date.replace(tzinfo=timezone.utc).isoformat(),end_date=vol.end_date.replace(tzinfo=timezone.utc).isoformat(),**changes)


def test_unknown_historical_awards_are_not_reported_as_complete_total(client,db_session,timed):
    host,user,_,vol,_=timed
    db_session.add_all([
        models.VolunteerCertification(volunteer_id=vol.id,user_id=host.id,content='old report',status='APPROVED',awarded_points=None),
        models.VolunteerCertification(volunteer_id=vol.id,user_id=user.id,content='new report',status='APPROVED',awarded_points=50),
    ])
    db_session.commit()
    assert client.get(f'/volunteers/{vol.id}').json()['paid_points'] is None
    assert next(v for v in client.get('/volunteers').json()['items'] if v['id']==vol.id)['paid_points'] is None


@pytest.mark.parametrize('actor,kind',[('host','COMMUNITY'),('admin','OFFICIAL')])
def test_zero_capacity_and_origin_classification_without_promotion(client,db_session,timed,actor,kind):
    host,_,admin,vol,_=timed
    result=client.post('/volunteers',headers=auth(admin if actor=='admin' else host),json=registration(vol,activity_type='OFFICIAL'))
    assert result.status_code==200,result.text
    data=result.json();assert data['capacity']==0 and data['activity_type']==kind and data['reward_policy']=='TIME_V2'
    assert client.patch(f"/volunteers/{data['id']}/promote",headers=auth(admin),json={'reward_point':999}).status_code==404


@pytest.mark.parametrize('minutes',[None,0,481])
def test_expected_minutes_required_and_bounded(client,timed,minutes):
    host,_,_,vol,_=timed;body=registration(vol);body['expected_minutes']=minutes
    if minutes is None:body.pop('expected_minutes')
    assert client.post('/volunteers',headers=auth(host),json=body).status_code==422


def test_zero_capacity_blocks_applicants_but_host_can_report(client,db_session,timed,monkeypatch):
    host,user,admin,vol,clock=timed
    vol.start_date=datetime.utcnow()-timedelta(hours=2);vol.end_date=datetime.utcnow()+timedelta(hours=1);db_session.commit()
    assert client.post(f'/volunteers/{vol.id}/apply',headers=auth(user)).status_code==400
    clock[0]=vol.end_date+timedelta(minutes=1)
    assert client.post(f'/volunteers/{vol.id}/certifications',headers=auth(host),data=report_data(vol)).status_code==200


@pytest.mark.parametrize('changes',[
 {'activity_started_at':''},{'activity_started_at':'2026-11-17T00:00:00'},
 {'activity_started_at':'2026-11-16T23:59:00Z'},{'activity_ended_at':'2026-11-17T09:00:00Z'},
 {'break_minutes':-1},{'break_minutes':60},{'activity_ended_at':'2026-11-17T00:00:00Z'},
])
def test_invalid_report_times_never_submit(client,db_session,timed,changes):
    host,_,_,vol,clock=timed;clock[0]=vol.end_date+timedelta(minutes=1)
    result=client.post(f'/volunteers/{vol.id}/certifications',headers=auth(host),data={**report_data(vol),**changes})
    assert result.status_code==422,result.text
    assert db_session.query(models.VolunteerCertification).count()==0


def test_breaks_confirmation_and_overlapping_paid_time(client,db_session,timed):
    host,_,admin,vol,clock=timed;clock[0]=vol.end_date+timedelta(minutes=1)
    client.post(f'/volunteers/{vol.id}/certifications',headers=auth(host),data=report_data(vol,119,1))
    cert=db_session.query(models.VolunteerCertification).one();path=f'/volunteers/certifications/{cert.id}/approve?revision=1'
    assert client.post(path,headers=auth(admin)).status_code==422
    queue=client.get('/users/admin/certifications',headers=auth(admin)).json()[0]
    assert queue['expected_reward']==50 and queue['activity_minutes']==119
    other=models.Volunteer(title='기존 활동',content='test',location='공원',capacity=0,user_id=host.id,region_id=host.region_id,start_date=vol.start_date,end_date=vol.end_date)
    db_session.add(other);db_session.flush()
    previous=models.VolunteerCertification(volunteer_id=other.id,user_id=host.id,content='기존 인증',status='APPROVED',activity_started_at=vol.start_date,activity_ended_at=vol.start_date+timedelta(minutes=30),awarded_points=50)
    db_session.add(previous);db_session.commit()
    assert client.post(path+'&time_verified=true',headers=auth(admin)).status_code==409


def test_close_recruitment_preserves_end_and_submission_window(client,db_session,timed):
    host,_,admin,vol,clock=timed;end=vol.end_date
    result=client.post(f'/volunteers/{vol.id}/complete',headers=auth(admin))
    assert result.status_code==200
    db_session.refresh(vol);assert vol.status=='RECRUITMENT_CLOSED' and vol.end_date==end
    assert client.post(f'/volunteers/{vol.id}/certifications',headers=auth(host),data=report_data(vol)).status_code==409
    clock[0]=end+timedelta(minutes=1)
    assert client.post(f'/volunteers/{vol.id}/certifications',headers=auth(host),data=report_data(vol)).status_code==200


def test_concurrent_overlapping_activities_pay_once(committed_rows,committed_reviewer):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier
    from types import SimpleNamespace
    from sqlalchemy.orm import Session
    from fastapi import HTTPException
    from app.database import engine
    user_id,*_,region_id=committed_rows
    ids=[];cert_ids=[];start=datetime.utcnow()-timedelta(days=1,hours=2)
    with Session(engine) as db:
        for _ in range(2):
            vol=models.Volunteer(title='겹치는 활동',content='test',location='공원',capacity=1,user_id=user_id,region_id=region_id,
                start_date=start,end_date=start+timedelta(hours=1),activity_type='OFFICIAL',reward_policy='TIME_V2',reward_point=50,expected_minutes=60,reward_budget=100)
            db.add(vol);db.flush();ids.append(vol.id)
            cert=models.VolunteerCertification(volunteer_id=vol.id,user_id=user_id,content='report',status='PENDING',activity_started_at=start,activity_ended_at=start+timedelta(hours=1))
            db.add(cert);db.flush();cert_ids.append(cert.id)
        db.commit()
    gate=Barrier(2)
    def approve(cid):
        with Session(engine) as db:
            gate.wait(timeout=10)
            try:
                volunteers.approve_certification(cid,db,SimpleNamespace(id=committed_reviewer,is_admin=True),revision=1,time_verified=True)
                return 200
            except HTTPException as error:
                db.rollback();return error.status_code
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            assert sorted(executor.map(approve,cert_ids))==[200,409]
        with Session(engine) as db:
            assert db.get(models.User,user_id).total_point==150
            assert db.query(models.PointHistory).filter_by(user_id=user_id).count()==1
    finally:
        with Session(engine) as db:
            db.query(models.VolunteerCertification).filter(models.VolunteerCertification.id.in_(cert_ids)).delete(synchronize_session=False)
            db.query(models.Volunteer).filter(models.Volunteer.id.in_(ids)).delete(synchronize_session=False)
            db.commit()


def test_failed_payment_commit_rolls_back_budget_status_and_points(client,db_session,timed,monkeypatch):
    _,user,admin,vol,clock=timed
    clock[0]=vol.end_date+timedelta(minutes=1)
    client.post(f'/volunteers/{vol.id}/certifications',headers=auth(user),data=report_data(vol))
    cert=db_session.query(models.VolunteerCertification).one()
    def fail():raise RuntimeError('synthetic transaction failure')
    monkeypatch.setattr(db_session,'commit',fail)
    result=client.post(f'/volunteers/certifications/{cert.id}/approve?revision=1&time_verified=true',headers=auth(admin))
    assert result.status_code==500
    db_session.rollback();db_session.refresh(user);db_session.refresh(vol);db_session.refresh(cert)
    assert user.total_point==0 and vol.reward_spent==0
    assert cert.status=='PENDING' and cert.awarded_points is None and not cert.reward_processed
    assert db_session.query(models.PointHistory).filter_by(user_id=user.id).count()==0
