import pytest
import jwt
from app.models import Region, Post
from app.security import create_access_token


def headers(user):
    return {'Authorization':'Bearer '+create_access_token({'sub':str(user.id),'sv':user.session_version})}


@pytest.mark.parametrize('district',['기흥구','수지구','처인구'])
def test_admin_region_changes_new_posts_and_token_but_not_old_posts(client, db_session, user_factory, district):
    admin=user_factory(is_admin=True)
    old_region=admin.region_id
    old=Post(user_id=admin.id,region_id=old_region,title='기존 글',content='합성 데이터')
    db_session.add(old)
    target=db_session.query(Region).filter_by(name=f'경기도 용인시 {district}').first()
    if target is None:
        target=Region(name=f'경기도 용인시 {district}')
        db_session.add(target)
    db_session.commit()
    response=client.put('/account/admin-region',json={'district':district},headers=headers(admin))
    assert response.status_code==200
    data=response.json()
    assert data['region_id']==target.id
    assert jwt.decode(data['access_token'],options={'verify_signature':False})['region_id']==target.id
    db_session.refresh(admin);db_session.refresh(old)
    assert admin.region_id==target.id and old.region_id==old_region
    assert admin.residence_verified_at is None and admin.residence_region_id is None
    created=client.post('/posts',json={'title':'변경 뒤 글','content':'지역 확인'},headers={'Authorization':'Bearer '+data['access_token']})
    assert created.status_code==200 and created.json()['region_id']==target.id
    admin.is_admin=False;db_session.commit()
    assert client.put('/account/admin-region',json={'district':district},headers=headers(admin)).status_code==403
    assert client.post('/posts',json={'title':'권한 해제 뒤 글','content':'차단 확인'},headers=headers(admin)).status_code==403


def test_normal_user_cannot_switch_region(client, db_session, user_factory):
    user=user_factory();before=user.region_id
    response=client.put('/account/admin-region',json={'district':'수지구'},headers=headers(user))
    assert response.status_code==403
    db_session.refresh(user);assert user.region_id==before


def test_admin_region_requires_supported_and_seeded_district(client, db_session, user_factory):
    admin=user_factory(is_admin=True);before=admin.region_id
    assert client.put('/account/admin-region',json={'district':'강남구'},headers=headers(admin)).status_code==422
    assert client.put('/account/admin-region',json={'district':'수지구'},headers=headers(admin)).status_code==503
    db_session.refresh(admin);assert admin.region_id==before
