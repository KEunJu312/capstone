from datetime import datetime, timedelta
from io import BytesIO
from pathlib import Path
import zipfile
import pytest
from fastapi import HTTPException, UploadFile
from app import models
from app.security import create_access_token
from app.uploads import read_report


def auth(user):
    return {'Authorization': 'Bearer ' + create_access_token({'sub': str(user.id)})}


@pytest.fixture
def report_setup(db_session, user_factory, monkeypatch, tmp_path):
    host=user_factory(email='host@example.test'); participant=user_factory(email='participant@example.test')
    admin=user_factory(email='review@example.test',is_admin=True)
    vol=models.Volunteer(title='보고서 점검',content='테스트',location='용인시',capacity=3,
        start_date=datetime.utcnow(),end_date=datetime.utcnow(),user_id=host.id,region_id=host.region_id,
        activity_type='OFFICIAL',reward_point=25)
    db_session.add(vol);db_session.flush()
    db_session.add(models.VolunteerApplication(volunteer_id=vol.id,user_id=participant.id))
    db_session.commit(); monkeypatch.chdir(tmp_path)
    return host,participant,admin,vol


@pytest.mark.parametrize('role',['host','participant'])
def test_report_edit_latest_revision_private_download_and_single_reward(client,db_session,report_setup,role):
    host,participant,admin,vol=report_setup;user=host if role=='host' else participant;other=participant if role=='host' else host
    path=f'/volunteers/{vol.id}/certifications';payload=b'%PDF-1.7\nreport\n%%EOF'
    result=client.post(path,headers=auth(user),files={'file':('report.pdf',payload,'application/pdf')})
    assert result.status_code==200,result.text
    cert=db_session.query(models.VolunteerCertification).one();cid=cert.id;old=cert.image_url
    assert cert.content=='' and cert.revision==1
    assert client.get(old).status_code==401
    assert client.get(old,headers=auth(other)).status_code==404
    response=client.get(old,headers=auth(admin));assert response.status_code==200 and 'attachment' in response.headers['content-disposition']
    assert response.headers['cache-control']=='private, no-store'
    assert client.put(path,headers=auth(user),data={'revision':1,'content':'최종 보고서'}).status_code==200
    db_session.refresh(cert);assert cert.revision==2 and cert.status=='PENDING' and cert.image_url==old and Path(old.lstrip('/')).exists()
    queue=client.get('/users/admin/certifications',headers=auth(admin)).json()[0]
    assert queue['content']=='최종 보고서' and queue['revision']==2 and queue['user_id']==user.id and queue['can_view_member']
    for action in ['approve','reject']:
        assert client.post(f'/volunteers/certifications/{cid}/{action}?revision=1',headers=auth(admin)).status_code==409
        assert client.post(f'/volunteers/certifications/{cid}/{action}',headers=auth(admin)).status_code==409
    assert client.put(path,headers=auth(user),data={'revision':1,'content':'stale'}).status_code==409
    assert client.put(path,headers=auth(user),data={'revision':2,'content':'파일 교체'},files={'file':('new.pdf',payload,'application/pdf')}).status_code==200
    db_session.refresh(cert);assert not Path(old.lstrip('/')).exists() and cert.revision==3
    assert client.get(old,headers=auth(user)).status_code==404
    assert client.post(f'/volunteers/certifications/{cid}/approve?revision=3',headers=auth(admin)).json()['awarded_points']==25
    db_session.refresh(user);assert user.total_point==25
    assert db_session.query(models.PointHistory).filter_by(user_id=user.id).count()==1
    assert db_session.query(models.PointLog).filter_by(user_id=user.id).count()==1
    assert client.put(path,headers=auth(user),data={'revision':3,'content':'승인 뒤 수정'}).status_code==409
    assert client.post(path,headers=auth(user),data={'content':'승인 뒤 재제출'}).status_code==409
    db_session.refresh(cert);assert cert.status=='APPROVED' and cert.revision==3
    detail=client.get(f'/users/admin/members/{user.id}',headers=auth(admin));assert detail.status_code==200
    assert detail.json()['nickname']==user.nickname and detail.headers['cache-control']=='no-store'
    assert client.get(f'/users/admin/members/{user.id}',headers=auth(other)).status_code==403
    assert client.get(f'/users/admin/members/{user.id}').status_code==401


@pytest.mark.parametrize('state',['PENDING','REJECTED','APPROVED'])
def test_existing_report_edits_keep_id_and_legacy_reward_marker(client,db_session,report_setup,state):
    host,participant,admin,vol=report_setup
    cert=models.VolunteerCertification(user_id=participant.id,volunteer_id=vol.id,content='before',status=state,reject_reason='old')
    db_session.add(cert);db_session.commit();cid=cert.id
    path=f'/volunteers/{vol.id}/certifications'
    result=client.put(path,headers=auth(participant),data={'content':'after','revision':1})
    if state=='APPROVED':
        assert result.status_code==409
        db_session.refresh(cert);assert cert.content=='before' and cert.status=='APPROVED'
        return
    assert result.status_code==200
    db_session.refresh(cert);assert cert.id==cid and cert.status=='PENDING' and cert.reject_reason is None
    assert cert.reward_processed==(state=='APPROVED')
    assert client.get('/users/me/applications',headers=auth(participant)).json()[0]['cert_revision']==2
    assert client.post(path,headers=auth(participant),data={'content':'duplicate'}).status_code==400


def test_invalid_and_unauthorized_report_changes_do_not_touch_existing(client,db_session,report_setup,user_factory):
    host,participant,admin,vol=report_setup;outside=user_factory(email='outside@example.test');db_session.commit()
    path=f'/volunteers/{vol.id}/certifications'
    assert client.post(path,headers=auth(outside),data={'content':'no'}).status_code==400
    assert client.put(path,headers=auth(participant),data={'revision':1,'content':'missing'}).status_code==404
    for content in ['   ','x'*5001]:assert client.post(path,headers=auth(participant),data={'content':content}).status_code==400
    assert client.post(path,headers=auth(participant),data={'content':'before'}).status_code==200
    assert client.put(path,headers=auth(outside),data={'revision':1,'content':'no'}).status_code==400
    assert client.put(path,headers=auth(participant),data={'revision':1,'content':'after'},files={'file':('bad.pdf',b'<script>','application/pdf')}).status_code==400
    cert=db_session.query(models.VolunteerCertification).one();assert cert.content=='before' and cert.revision==1
    assert client.get('/users/admin/certifications?page=0',headers=auth(admin)).status_code==422
    admin.is_admin=False;admin.staff_role='COORDINATOR';db_session.commit()
    assert client.get('/users/admin/certifications',headers=auth(admin)).json()[0]['can_view_member'] is False
    assert client.get(f'/users/admin/members/{participant.id}',headers=auth(admin)).status_code==403


def archive(entries):
    stream=BytesIO()
    with zipfile.ZipFile(stream,'w',zipfile.ZIP_DEFLATED) as file:
        for name,data in entries.items():file.writestr(name,data)
    return stream.getvalue()


@pytest.mark.parametrize('ext',['docx','hwpx'])
def test_report_document_container_validation(ext):
    entries={'[Content_Types].xml':'<Types/>','word/document.xml':'<document/>'} if ext=='docx' else {'mimetype':'application/hwp+zip','Contents/content.hpf':'<package/>','Contents/section0.xml':'<section/>'}
    data=archive(entries);assert read_report(UploadFile(filename='report.'+ext,file=BytesIO(data)))==(data,ext)
    for extra in [{'../escape':b'bad'},{'word/vbaProject.bin':b'bad'},{'word/embeddings/oleObject1.bin':b'bad'},{'huge':b'0'*(41*1024*1024)}]:
        with pytest.raises(HTTPException):read_report(UploadFile(filename='report.'+ext,file=BytesIO(archive(entries|extra))))


@pytest.mark.parametrize('name,payload',[('bad.hwp',b'not ole'),('bad.pdf',b'not pdf'),('bad.docx',b'not zip'),('bad.exe',b'MZ'),('large.pdf',b'0'*(10*1024*1024+1))], ids=['hwp','pdf','docx','exe','oversize'])
def test_bad_report_files_rejected(name,payload):
    with pytest.raises(HTTPException):read_report(UploadFile(filename=name,file=BytesIO(payload)))


def test_word_templates_are_valid_reports():
    root=Path(__file__).resolve().parents[3]
    for name in ['participant','host']:
        data=(root/f'frontend/public/forms/{name}-report.docx').read_bytes()
        assert read_report(UploadFile(filename=name+'.docx',file=BytesIO(data)))==(data,'docx')

def test_document_replace_commit_failure_preserves_original(client,db_session,report_setup,monkeypatch):
    host,participant,admin,vol=report_setup
    path=f'/volunteers/{vol.id}/certifications';payload=b'%PDF-1.7\nreport\n%%EOF'
    assert client.post(path,headers=auth(participant),files={'file':('report.pdf',payload,'application/pdf')}).status_code==200
    cert=db_session.query(models.VolunteerCertification).one();before=cert.image_url
    def fail():raise RuntimeError('simulated commit failure')
    monkeypatch.setattr(db_session,'commit',fail)
    result=client.put(path,headers=auth(participant),data={'revision':1},files={'file':('replacement.pdf',payload,'application/pdf')})
    assert result.status_code == 500
    assert list(Path('uploads/reports').iterdir())==[Path(before.lstrip('/'))]
    db_session.refresh(cert);assert cert.image_url==before and cert.revision==1
