from datetime import datetime, timedelta, time, timezone
import pytest
from app.models import DailyMission, MissionVerification
from app.security import create_access_token
from app.services.mission_schedule import KST, publish_due_missions


def headers(user):
    return {'Authorization':'Bearer '+create_access_token({'sub':str(user.id)})}


def item(day):
    return dict(title='예약 미션', description='합성 테스트 내용', reward_points=20, mission_date=day.isoformat())


@pytest.mark.parametrize('admin,status', [(True,200),(False,403)])
def test_reservations_require_database_admin(client, db_session, user_factory, admin, status):
    user=user_factory(is_admin=admin)
    day=datetime.now(KST).date()
    response=client.post('/missions/admin/schedule',json={'missions':[item(day)]},headers=headers(user))
    assert response.status_code==status
    assert db_session.query(DailyMission).count()==(1 if admin else 0)


def test_publish_at_eight_kst_catchup_and_retries_are_idempotent(client, db_session, user_factory):
    user=user_factory(is_admin=True);day=datetime.now(KST).date();payload={'missions':[item(day)]}
    assert client.post('/missions/admin/schedule',json=payload,headers=headers(user)).json()['created']==1
    assert client.post('/missions/admin/schedule',json=payload,headers=headers(user)).json()['unchanged']==1
    row=db_session.query(DailyMission).one()
    assert not row.is_active
    at=datetime.combine(day,time(8),tzinfo=KST)
    assert row.scheduled_publish_at==at.astimezone(timezone.utc).replace(tzinfo=None)
    assert publish_due_missions(db_session,at-timedelta(seconds=1))==0
    assert publish_due_missions(db_session,at)==1
    assert publish_due_missions(db_session,at+timedelta(hours=3))==0
    db_session.expire_all();row=db_session.query(DailyMission).one()
    assert row.is_active and row.scheduled_publish_at is None
    assert client.delete(f'/missions/admin/schedule/{row.id}',headers=headers(user)).status_code==409


def test_batch_conflict_has_no_partial_rows_and_cancel_is_admin_only(client, db_session, user_factory):
    admin=user_factory(is_admin=True);regular=user_factory(email='other@example.test');day=datetime.now(KST).date()
    first=client.post('/missions/admin/schedule',json={'missions':[item(day)]},headers=headers(admin))
    assert first.status_code==200
    changed={**item(day),'title':'다른 내용'}
    response=client.post('/missions/admin/schedule',json={'missions':[item(day+timedelta(days=1)),changed]},headers=headers(admin))
    assert response.status_code==409 and db_session.query(DailyMission).count()==1
    assert client.post('/missions/admin/schedule',json={'missions':[item(day),item(day)]},headers=headers(admin)).status_code==422
    assert client.post('/missions/admin/schedule',json={'missions':[item(day-timedelta(days=1))]},headers=headers(admin)).status_code==422
    row=db_session.query(DailyMission).one()
    assert client.delete(f'/missions/admin/schedule/{row.id}',headers=headers(regular)).status_code==403
    assert client.delete(f'/missions/admin/schedule/{row.id}',headers=headers(admin)).status_code==200
    assert db_session.query(DailyMission).count()==0


def test_late_start_publishes_only_today_not_old_or_future_or_manual(db_session):
    day=datetime.now(KST).date();at=datetime.combine(day,time(11),tzinfo=KST)
    for delta in [-1,0,1]:
        d=day+timedelta(days=delta)
        db_session.add(DailyMission(**item(d),is_active=False,scheduled_publish_at=datetime.combine(d,time(8),tzinfo=KST).astimezone(timezone.utc).replace(tzinfo=None)))
    db_session.add(DailyMission(**item(day+timedelta(days=2)),is_active=False))
    db_session.commit()
    assert publish_due_missions(db_session,at)==1
    db_session.expire_all()
    assert [r.mission_date for r in db_session.query(DailyMission).filter_by(is_active=True)]==[day.isoformat()]


def test_edit_reschedules_date_preserves_published_state_and_deletes(client, db_session, user_factory):
    admin = user_factory(is_admin=True)
    today = datetime.now(KST).date()
    row = DailyMission(**item(today), is_active=True)
    db_session.add(row); db_session.commit()
    url = f'/missions/admin/{row.id}'
    assert client.put(url, json={**item(today), 'title':'수정 제목'}, headers=headers(admin)).status_code == 200
    db_session.refresh(row)
    assert row.title == '수정 제목' and row.is_active and row.scheduled_publish_at is None
    tomorrow = today + timedelta(days=1)
    assert client.put(url, json=item(tomorrow), headers=headers(admin)).status_code == 200
    db_session.refresh(row)
    assert not row.is_active and row.mission_date == tomorrow.isoformat()
    at = datetime.combine(tomorrow,time(8),tzinfo=KST)
    assert row.scheduled_publish_at == at.astimezone(timezone.utc).replace(tzinfo=None)
    assert publish_due_missions(db_session, at) == 1
    assert client.delete(url, headers=headers(admin)).status_code == 200
    assert client.delete(url, headers=headers(admin)).status_code == 404


@pytest.mark.parametrize('status', ['PENDING','APPROVED','REJECTED'])
def test_submitted_mission_cannot_be_changed_or_deleted(client, db_session, user_factory, status):
    admin = user_factory(is_admin=True)
    today = datetime.now(KST).date()
    row = DailyMission(**item(today), is_active=True)
    db_session.add(row); db_session.flush()
    db_session.add(MissionVerification(mission_id=row.id, user_id=admin.id, mission_date=today.isoformat(), photo_url='/synthetic.png', status=status))
    db_session.commit()
    url = f'/missions/admin/{row.id}'
    assert client.put(url, json={**item(today),'reward_points':99}, headers=headers(admin)).status_code == 409
    assert client.delete(url, headers=headers(admin)).status_code == 409
    db_session.refresh(row)
    assert row.reward_points == 20 and db_session.query(MissionVerification).count() == 1


@pytest.mark.parametrize('method', ['put','delete'])
def test_edit_delete_require_admin(client, db_session, user_factory, method):
    regular = user_factory()
    today = datetime.now(KST).date()
    row = DailyMission(**item(today), is_active=True)
    db_session.add(row); db_session.commit()
    kwargs = {'json':item(today)} if method == 'put' else {}
    assert getattr(client,method)(f'/missions/admin/{row.id}', headers=headers(regular), **kwargs).status_code == 403
    assert db_session.query(DailyMission).count() == 1


def test_edit_date_conflict_and_invalid_date_leave_original_unchanged(client, db_session, user_factory):
    admin=user_factory(is_admin=True); today=datetime.now(KST).date()
    rows=[DailyMission(**item(today+timedelta(days=d)),is_active=True) for d in [0,1]]
    db_session.add_all(rows); db_session.commit()
    url=f'/missions/admin/{rows[0].id}'
    assert client.put(url,json=item(today+timedelta(days=1)),headers=headers(admin)).status_code==409
    assert client.put(url,json=item(today-timedelta(days=1)),headers=headers(admin)).status_code==422
    db_session.refresh(rows[0])
    assert rows[0].mission_date==today.isoformat() and rows[0].is_active
