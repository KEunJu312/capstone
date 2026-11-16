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
    vol.activity_type = "COMMUNITY"; vol.reward_point = 0; vol.capacity = 1
    vol.start_date = clock[0] + timedelta(days=1); vol.end_date = vol.start_date + timedelta(hours=8)
    db_session.commit()
    return host, user, admin, vol, clock


def approve_plan(client, admin, vol, minutes=480, **overrides):
    payload = dict(expected_minutes=minutes, review_note="공원 공동 공간 정비", public_benefit_confirmed=True, safety_confirmed=True, budget_confirmed=True)
    return client.patch(f"/volunteers/{vol.id}/promote", headers=auth(admin), json={**payload, **overrides})


def report_data(vol, minutes=60, breaks=0):
    return dict(content="활동 결과 확인", activity_started_at=vol.start_date.replace(tzinfo=timezone.utc).isoformat(),
                activity_ended_at=(vol.start_date + timedelta(minutes=minutes + breaks)).replace(tzinfo=timezone.utc).isoformat(), break_minutes=breaks)


@pytest.mark.parametrize("minutes,points", [(1,0),(29,0),(30,50),(119,50),(120,100),(239,100),(240,150),(480,150)])
def test_actual_minutes_boundaries_and_single_payment(client, db_session, timed, minutes, points):
    _, user, admin, vol, clock = timed
    assert approve_plan(client,admin,vol).status_code == 200
    assert vol.reward_budget == 300
    clock[0] = vol.end_date + timedelta(minutes=1)
    result = client.post(f"/volunteers/{vol.id}/certifications", headers=auth(user), data=report_data(vol,minutes))
    assert result.status_code == 200, result.text
    cert = db_session.query(models.VolunteerCertification).one()
    path = f"/volunteers/certifications/{cert.id}/approve?revision=1&time_verified=true"
    result = client.post(path,headers=auth(admin))
    assert result.status_code == 200 and result.json()["awarded_points"] == points, result.text
    db_session.refresh(user); db_session.refresh(vol)
    assert user.total_point == points and vol.reward_spent == points
    assert cert.awarded_points == points
    assert client.post(path,headers=auth(admin)).status_code == 400
    assert db_session.query(models.PointHistory).filter_by(user_id=user.id).count() == int(points>0)


def test_solo_host_can_earn_and_unused_budget_settles(client, db_session, timed):
    host, user, admin, vol, clock = timed
    assert approve_plan(client,admin,vol,60).status_code == 200
    db_session.query(models.VolunteerApplication).filter_by(volunteer_id=vol.id).delete();db_session.commit()
    clock[0] = vol.end_date + timedelta(minutes=1)
    assert client.post(f"/volunteers/{vol.id}/certifications",headers=auth(host),data=report_data(vol,120)).status_code == 200
    cert = db_session.query(models.VolunteerCertification).one()
    result = client.post(f"/volunteers/certifications/{cert.id}/approve?revision=1&time_verified=true",headers=auth(admin))
    assert result.json()["awarded_points"] == 50  # The announced maximum is retained.
    clock[0] = vol.end_date + timedelta(days=8)
    data = client.get(f"/volunteers/{vol.id}").json()
    assert data["reward_budget_summary"] == dict(reserved=0,released=50,settled=True)
    own = client.get('/users/me/hosted-volunteers',headers=auth(host)).json()[0]
    assert own['awarded_points'] == 50 and own['activity_minutes'] == 120


@pytest.mark.parametrize("field,value",[("public_benefit_confirmed",False),("safety_confirmed",False),("budget_confirmed",False),("review_note"," "),("expected_minutes",29),("expected_minutes",481)])
def test_approval_requires_checked_conditions(client, db_session, timed, field, value):
    _,_,admin,vol,_=timed
    assert approve_plan(client,admin,vol,**{field:value}).status_code == 422
    db_session.refresh(vol); assert vol.activity_type == 'COMMUNITY' and vol.reward_budget == 0


def test_approval_is_before_start_and_cannot_be_forged_by_host(client,db_session,timed):
    host,_,admin,vol,clock=timed
    assert approve_plan(client,host,vol).status_code==403
    clock[0]=vol.start_date
    assert approve_plan(client,admin,vol).status_code==409


@pytest.mark.parametrize('field,value',[('capacity',2),('expected_minutes',120),('location','다른 장소'),('start_date','2026-11-17T01:00:00Z')])
def test_approved_conditions_cannot_change(client,db_session,timed,field,value):
    host,_,admin,vol,_=timed
    assert approve_plan(client,admin,vol,60).status_code==200
    assert client.patch(f'/volunteers/{vol.id}',headers=auth(host),json={field:value}).status_code==409


@pytest.mark.parametrize('changes',[
    {'activity_started_at':''},{'activity_started_at':'2026-11-17T00:00:00'},
    {'activity_started_at':'2026-11-16T23:59:00Z'}, {'activity_ended_at':'2026-11-17T09:00:00Z'},
    {'break_minutes':-1},{'break_minutes':60},{'activity_ended_at':'2026-11-17T00:00:00Z'},
])
def test_invalid_report_times_never_submit(client,db_session,timed,changes):
    _,user,admin,vol,clock=timed;approve_plan(client,admin,vol)
    clock[0]=vol.end_date+timedelta(minutes=1)
    result=client.post(f'/volunteers/{vol.id}/certifications',headers=auth(user),data={**report_data(vol),**changes})
    assert result.status_code==422,result.text
    assert db_session.query(models.VolunteerCertification).count()==0


def test_breaks_review_confirmation_overlap_and_budget_are_enforced(client,db_session,timed):
    _,user,admin,vol,clock=timed;approve_plan(client,admin,vol)
    clock[0]=vol.end_date+timedelta(minutes=1)
    assert client.post(f'/volunteers/{vol.id}/certifications',headers=auth(user),data=report_data(vol,119,1)).status_code==200
    cert=db_session.query(models.VolunteerCertification).one()
    path=f'/volunteers/certifications/{cert.id}/approve?revision=1'
    assert client.post(path,headers=auth(admin)).status_code==422
    queue=client.get('/users/admin/certifications',headers=auth(admin)).json()[0]
    assert queue['expected_reward']==50 and queue['activity_minutes']==119
    other=models.Volunteer(title='기존 활동',content='test',location='공원',capacity=1,user_id=user.id,region_id=user.region_id,start_date=vol.start_date,end_date=vol.end_date)
    db_session.add(other);db_session.flush()
    previous=models.VolunteerCertification(volunteer_id=other.id,user_id=user.id,content='기존 인증',status='APPROVED',activity_started_at=vol.start_date,activity_ended_at=vol.start_date+timedelta(minutes=30),awarded_points=50)
    db_session.add(previous);db_session.commit()
    assert client.post(path+'&time_verified=true',headers=auth(admin)).status_code==409
    db_session.delete(previous);vol.reward_budget=49;db_session.commit()
    assert client.post(path+'&time_verified=true',headers=auth(admin)).status_code==409
    db_session.refresh(user);assert user.total_point==0


def test_pending_reports_keep_budget_reserved_after_deadline(client,db_session,timed):
    _,user,admin,vol,clock=timed;approve_plan(client,admin,vol,60)
    clock[0]=vol.end_date+timedelta(minutes=1)
    client.post(f'/volunteers/{vol.id}/certifications',headers=auth(user),data=report_data(vol))
    clock[0]=vol.end_date+timedelta(days=8)
    assert client.get(f'/volunteers/{vol.id}').json()['reward_budget_summary']==dict(reserved=100,released=0,settled=False)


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
                start_date=start,end_date=start+timedelta(hours=1),activity_type='OFFICIAL',reward_policy='TIME_V1',reward_point=50,expected_minutes=60,reward_budget=100)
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
            assert sum(v.reward_spent for v in db.query(models.Volunteer).filter(models.Volunteer.id.in_(ids)))==50
            assert db.query(models.PointHistory).filter_by(user_id=user_id).count()==1
    finally:
        with Session(engine) as db:
            db.query(models.VolunteerCertification).filter(models.VolunteerCertification.id.in_(cert_ids)).delete(synchronize_session=False)
            db.query(models.Volunteer).filter(models.Volunteer.id.in_(ids)).delete(synchronize_session=False)
            db.commit()


def test_failed_payment_commit_rolls_back_budget_status_and_points(client,db_session,timed,monkeypatch):
    _,user,admin,vol,clock=timed
    approve_plan(client,admin,vol,60);clock[0]=vol.end_date+timedelta(minutes=1)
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
