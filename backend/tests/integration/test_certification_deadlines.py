from datetime import datetime, timedelta
from pathlib import Path
import pytest
from app import models
from app.services import certification_policy
from app.routers import volunteers
from tests.integration.test_activity_reports import auth, report_setup


@pytest.fixture
def clock(monkeypatch):
    value=[datetime(2026,11,16,3,0)]
    monkeypatch.setattr(certification_policy,'utc_now',lambda:value[0])
    monkeypatch.setattr(volunteers,'utc_now',lambda:value[0])
    return value


@pytest.mark.parametrize('state',[None,'PENDING','REJECTED'])
@pytest.mark.parametrize('offset,expected',[(-1,200),(0,409),(1,409)])
def test_fixed_deadline_boundary(client,db_session,report_setup,clock,state,offset,expected):
    host,user,admin,vol=report_setup
    vol.end_date=clock[0]-timedelta(days=7)+timedelta(microseconds=-offset)
    cert=None
    if state:
        cert=models.VolunteerCertification(volunteer_id=vol.id,user_id=user.id,content='before',status=state)
        if state=='REJECTED':cert.resubmission_deadline=clock[0]-timedelta(microseconds=offset)
        db_session.add(cert)
    db_session.commit()
    path=f'/volunteers/{vol.id}/certifications'
    result=client.put(path,headers=auth(user),data={'revision':1,'content':'after'}) if state else client.post(path,headers=auth(user),data={'content':'after'})
    assert result.status_code==expected,result.text
    row=client.get('/users/me/applications',headers=auth(user)).json()[0]
    assert row['cert_can_submit']==(expected==200)
    assert datetime.fromisoformat(row['cert_deadline']).utcoffset()==timedelta(0)
    if expected!=200 and cert:
        db_session.refresh(cert);assert cert.content=='before' and cert.status==state
    assert user.total_point==0


def test_before_end_and_schedule_extension_are_blocked(client,db_session,report_setup,clock):
    host,user,admin,vol=report_setup
    vol.end_date=clock[0]+timedelta(hours=1);vol.start_date=clock[0]-timedelta(days=1);db_session.commit()
    path=f'/volunteers/{vol.id}/certifications'
    assert client.post(path,headers=auth(user),data={'content':'early'}).status_code==409
    vol.end_date=clock[0]-timedelta(days=8);vol.start_date=vol.end_date-timedelta(days=1);db_session.commit()
    assert client.patch(f'/volunteers/{vol.id}',headers=auth(host),json={'end_date':(clock[0]+timedelta(days=1)).isoformat()}).status_code==409
    assert client.post(path,headers=auth(user),data={'content':'late'}).status_code==409


def test_reject_reason_version_and_renewed_window(client,db_session,report_setup,clock):
    host,user,admin,vol=report_setup
    vol.end_date=clock[0]-timedelta(days=6);db_session.commit()
    path=f'/volunteers/{vol.id}/certifications'
    assert client.post(path,headers=auth(user),data={'content':'first'}).status_code==200
    cert=db_session.query(models.VolunteerCertification).one();reject=f'/volunteers/certifications/{cert.id}/reject'
    for reason in ['', '  ', 'x'*1001]:
        assert client.post(reject,headers=auth(admin),params={'revision':1,'reason':reason}).status_code==422
    assert client.post(reject,headers=auth(admin),params={'revision':1,'reason':'  사진을 보완해 주세요.  '}).status_code==200
    db_session.refresh(cert);deadline=cert.resubmission_deadline
    assert cert.status=='REJECTED' and cert.revision==2 and cert.reject_reason=='사진을 보완해 주세요.'
    assert deadline==clock[0]+timedelta(days=7)
    assert client.put(path,headers=auth(user),data={'revision':1,'content':'stale'}).status_code==409
    assert client.post(path,headers=auth(user),data={'content':'bypass'}).status_code==400
    clock[0]+=timedelta(days=6)
    assert client.put(path,headers=auth(user),data={'revision':2,'content':'fixed'}).status_code==200
    db_session.refresh(cert);assert cert.status=='PENDING' and cert.resubmission_deadline==deadline
    assert cert.reject_reason is None and cert.revision==3
    clock[0]=deadline
    assert client.put(path,headers=auth(user),data={'revision':3,'content':'late edit'}).status_code==409
    # A timely submission remains reviewable after its editing window closes.
    approved=client.post(f'/volunteers/certifications/{cert.id}/approve',headers=auth(admin),params={'revision':3})
    assert approved.status_code==200 and approved.json()['awarded_points']==25
    assert client.put(path,headers=auth(user),data={'revision':3,'content':'after approval'}).status_code==409
    assert db_session.query(models.PointHistory).filter_by(user_id=user.id).count()==1
    assert db_session.query(models.Notification).filter_by(user_id=user.id).one().link=='/mypage?tab=MY_VOLUNTEERS'


def test_expired_rejected_report_does_not_write_files(client,db_session,report_setup,clock):
    _,user,_,vol=report_setup;vol.end_date=clock[0]-timedelta(days=9)
    cert=models.VolunteerCertification(volunteer_id=vol.id,user_id=user.id,content='before',status='REJECTED',resubmission_deadline=clock[0])
    db_session.add(cert);db_session.commit()
    result=client.put(f'/volunteers/{vol.id}/certifications',headers=auth(user),data={'revision':1},files={'file':('new.pdf',b'%PDF-1.7\n%%EOF','application/pdf')})
    assert result.status_code==409 and not Path('uploads').exists()
    assert cert.content=='before' and user.total_point==0


def test_failed_approval_is_atomic(client,db_session,report_setup,clock,monkeypatch):
    _,user,admin,vol=report_setup;vol.end_date=clock[0]-timedelta(days=1)
    cert=models.VolunteerCertification(volunteer_id=vol.id,user_id=user.id,content='report',status='PENDING')
    db_session.add(cert);db_session.commit()
    original=db_session.commit
    def fail():
        db_session.flush();db_session.rollback();raise RuntimeError('simulated commit failure')
    monkeypatch.setattr(db_session,'commit',fail)
    result=client.post(f'/volunteers/certifications/{cert.id}/approve',headers=auth(admin),params={'revision':1})
    assert result.status_code==500
    monkeypatch.setattr(db_session,'commit',original)
    db_session.refresh(cert);db_session.refresh(user)
    assert cert.status=='PENDING' and not cert.reward_processed and user.total_point==0
    assert db_session.query(models.PointHistory).filter_by(user_id=user.id).count()==0
    assert db_session.query(models.PointLog).filter_by(user_id=user.id).count()==0


def test_rejected_participation_cannot_submit(client,db_session,report_setup):
    _,user,_,vol=report_setup
    db_session.query(models.VolunteerApplication).filter_by(user_id=user.id).update({'status':'REJECTED'});db_session.commit()
    assert client.post(f'/volunteers/{vol.id}/certifications',headers=auth(user),data={'content':'not eligible'}).status_code==400
    row=client.get('/users/me/applications',headers=auth(user)).json()[0]
    assert row['cert_can_submit'] is False and '거절' in row['cert_block_reason']
