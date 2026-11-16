"""Real PostgreSQL transactions; only run-scoped rows are committed/removed."""
import uuid
from datetime import datetime, timedelta
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
import pytest
from fastapi import HTTPException
from sqlalchemy.orm import Session
from app.database import engine
from app import models
from app.routers.shop import buy_product
from app.routers.missions import approve_mission


@pytest.fixture
def committed_rows():
    with Session(engine) as db:
        region = models.Region(name='concurrency-'+uuid.uuid4().hex)
        db.add(region);db.flush()
        user = models.User(email=uuid.uuid4().hex+'@example.test',region_id=region.id,total_point=100,is_admin=False,email_verified_at=datetime.utcnow(),phone_verified_at=datetime.utcnow(),identity_reference_hash=uuid.uuid4().hex+uuid.uuid4().hex,residence_verified_at=datetime.utcnow(),residence_region_id=region.id)
        product = models.Product(name='concurrency',description='test',price=60,is_active=True)
        db.add_all([user,product]);db.flush()
        mission = models.DailyMission(title='동시 승인',description='test',reward_points=30,mission_date='2026-10-26')
        db.add(mission);db.flush()
        verification = models.MissionVerification(mission_id=mission.id,user_id=user.id,mission_date=mission.mission_date,photo_url='/test.png',status='PENDING')
        db.add(verification);db.commit()
        ids = user.id,product.id,verification.id,mission.id,region.id
    try:
        yield ids
    finally:
        user_id,product_id,verification_id,mission_id,region_id=ids
        with Session(engine) as db:
            for model,condition in (
                (models.IdempotencyRecord,models.IdempotencyRecord.user_id==user_id),
                (models.Purchase,models.Purchase.user_id==user_id),
                (models.PointHistory,models.PointHistory.user_id==user_id),
                (models.PointLog,models.PointLog.user_id==user_id),
                (models.Notification,models.Notification.user_id==user_id),
                (models.MissionVerification,models.MissionVerification.id==verification_id),
                (models.DailyMission,models.DailyMission.id==mission_id),
                (models.User,models.User.id==user_id),
                (models.Product,models.Product.id==product_id),
                (models.Region,models.Region.id==region_id)):
                db.query(model).filter(condition).delete(synchronize_session=False)
            db.commit()


def race(operation):
    barrier=Barrier(2)
    def run(_):
        with Session(engine) as db:
            # Both requests load their own identity before either starts mutation.
            barrier.wait(timeout=10)
            try:
                operation(db)
                return 200
            except HTTPException as exc:
                db.rollback()
                return exc.status_code
    with ThreadPoolExecutor(max_workers=2) as executor:
        return sorted(executor.map(run,range(2)))


def test_concurrent_follow_toggles_are_serialized(committed_rows):
    from app.routers.posts import toggle_follow
    user_id, _, _, _, region_id = committed_rows
    with Session(engine) as db:
        post = models.Post(user_id=user_id, region_id=region_id, title="동시 스크랩", content="내용")
        db.add(post); db.commit(); post_id = post.id
    try:
        assert race(lambda db: toggle_follow(post_id, db, db.get(models.User, user_id))) == [200, 200]
        with Session(engine) as db:
            assert db.query(models.IssueFollow).filter_by(user_id=user_id, post_id=post_id).count() == 0
    finally:
        with Session(engine) as db:
            db.query(models.IssueFollow).filter_by(post_id=post_id).delete()
            db.query(models.Post).filter_by(id=post_id).delete()
            db.commit()


def test_different_followers_do_not_block_each_others_commit(committed_rows):
    from app.routers.posts import toggle_follow
    user_id, _, _, _, region_id = committed_rows
    with Session(engine) as db:
        other = models.User(email=uuid.uuid4().hex+'@example.test', region_id=region_id)
        post = models.Post(user_id=user_id, region_id=region_id, title='서로 다른 스크랩', content='내용')
        db.add_all([other, post]); db.commit(); other_id, post_id = other.id, post.id
    barrier = Barrier(2)
    def run(uid):
        with Session(engine) as db:
            commit = db.commit
            def commit_together():
                barrier.wait(timeout=10)
                commit()
            db.commit = commit_together
            return toggle_follow(post_id, db, db.get(models.User, uid))['following']
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            assert list(executor.map(run, [user_id, other_id])) == [True, True]
        with Session(engine) as db:
            assert db.query(models.IssueFollow).filter_by(post_id=post_id).count() == 2
    finally:
        with Session(engine) as db:
            db.query(models.IssueFollow).filter_by(post_id=post_id).delete()
            db.query(models.Post).filter_by(id=post_id).delete()
            db.query(models.User).filter_by(id=other_id).delete()
            db.commit()


def test_concurrent_purchase_cannot_overspend(committed_rows):
    user_id, product_id, *_ = committed_rows
    assert race(lambda db: buy_product(product_id,db,db.get(models.User,user_id))) == [200,400]
    with Session(engine) as db:
        assert db.get(models.User,user_id).total_point == 40
        assert db.query(models.Purchase).filter_by(user_id=user_id).count()==1
        assert db.query(models.PointHistory).filter_by(user_id=user_id).one().amount==-60


def test_concurrent_approval_only_rewards_once(committed_rows, committed_reviewer):
    from types import SimpleNamespace
    user_id,_,verification_id,*_ = committed_rows
    assert race(lambda db: approve_mission(verification_id,db,SimpleNamespace(id=committed_reviewer,is_admin=True))) == [200,400]
    with Session(engine) as db:
        assert db.get(models.User,user_id).total_point == 130
        assert db.query(models.PointHistory).filter_by(user_id=user_id).count()==1
        assert db.query(models.PointLog).filter_by(user_id=user_id).count()==1


def test_failed_purchase_commit_can_be_rolled_back(committed_rows, monkeypatch):
    user_id,product_id,*_=committed_rows
    with Session(engine) as db:
        def fail():
            db.flush()
            raise RuntimeError('simulated commit failure')
        monkeypatch.setattr(db,'commit',fail)
        with pytest.raises(RuntimeError):
            buy_product(product_id,db,db.get(models.User,user_id),"failed-commit-request-key")
        db.rollback()
    with Session(engine) as db:
        assert db.get(models.User,user_id).total_point==100
        assert db.query(models.Purchase).filter_by(user_id=user_id).count()==0
        assert db.query(models.PointHistory).filter_by(user_id=user_id).count()==0
        assert db.query(models.IdempotencyRecord).filter_by(user_id=user_id).count()==0


def test_concurrent_retries_create_only_one_purchase(committed_rows):
    user_id,product_id,*_=committed_rows
    key='concurrent-retry-test-key'
    assert race(lambda db: buy_product(product_id,db,db.get(models.User,user_id),key)) == [200,200]
    with Session(engine) as db:
        assert db.get(models.User,user_id).total_point==40
        assert db.query(models.Purchase).filter_by(user_id=user_id).count()==1
        assert db.query(models.IdempotencyRecord).filter_by(user_id=user_id,key=key).count()==1


def test_concurrent_retries_deduct_coupon_once(committed_rows):
    from app.routers.shop import deduct_coupon_balance, DeductRequest
    user_id,product_id,*_=committed_rows
    with Session(engine) as db:
        coupon=models.Purchase(user_id=user_id,product_id=product_id,total_amount=100,remaining_balance=100,is_used=False)
        db.add(coupon);db.commit();coupon_id=coupon.id
    assert race(lambda db: deduct_coupon_balance(f'MOYEO-COUPON-{coupon_id}',DeductRequest(deduct_amount=30),
        db,db.get(models.User,user_id),'concurrent-coupon-retry-key')) == [200,200]
    with Session(engine) as db:
        assert db.get(models.Purchase,coupon_id).remaining_balance==70


def test_concurrent_normalized_email_signup_has_one_account(committed_rows):
    from app.routers.auth import signup, SignupInput
    from app.account_flows import digest, POLICY_VERSION
    *_,region_id=committed_rows
    email='race-'+uuid.uuid4().hex+'@example.test'
    flow_id, nonce = uuid.uuid4().hex, uuid.uuid4().hex + uuid.uuid4().hex
    identity_id, identity_nonce = uuid.uuid4().hex, uuid.uuid4().hex + uuid.uuid4().hex
    with Session(engine) as db:
        db.get(models.Region, region_id).name = '경기도 용인시 기흥구'
        db.add(models.AccountChallenge(id=flow_id, purpose='SIGNUP_READY', target_hash=digest(digest(email)),
            request_hash=digest('test'), code_hash=digest(flow_id + nonce), expires_at=datetime.utcnow()+timedelta(minutes=5)))
        db.add(models.AccountChallenge(id=identity_id, purpose='SIGNUP_IDENTITY_READY', target_hash=digest(email),
            request_hash=digest('test'), code_hash=digest(identity_id + identity_nonce), expires_at=datetime.utcnow()+timedelta(minutes=5),
            context={'credential_hash':digest(flow_id+'.'+nonce),'reference':digest(email),'phone':'010'+str(int(uuid.uuid4().hex[:8],16)%100000000).zfill(8)}))
        db.commit()
    try:
        results=race(lambda db: signup(SignupInput(email=email.upper(),password='Test-password-123!',
            nickname='중복가입',region_id=region_id, email_ticket=flow_id+'.'+nonce, identity_ticket=identity_id+'.'+identity_nonce,
            terms_accepted=True, privacy_accepted=True, policy_version=POLICY_VERSION),db))
        assert results[0]==200 and results[1] in (400,409)
        with Session(engine) as db:
            assert db.query(models.User).filter_by(email=email).count()==1
    finally:
        with Session(engine) as db:
            db.query(models.AccountChallenge).filter(models.AccountChallenge.id.in_([flow_id,identity_id])).delete(synchronize_session=False)
            db.query(models.User).filter_by(email=email).delete(synchronize_session=False)
            db.commit()


def test_concurrent_different_email_signup_for_same_person_creates_one_account(committed_rows):
    from app.routers.auth import signup, SignupInput
    from app.account_flows import digest, POLICY_VERSION
    *_, region_id = committed_rows
    reference = uuid.uuid4().hex + uuid.uuid4().hex
    phone = '010' + str(int(uuid.uuid4().hex[:8], 16) % 100000000).zfill(8)
    payloads, flow_ids = [], []
    with Session(engine) as db:
        db.get(models.Region, region_id).name = '경기도 용인시 기흥구'
        for _ in range(2):
            email = uuid.uuid4().hex + '@example.test'
            email_id, identity_id = uuid.uuid4().hex, uuid.uuid4().hex
            email_nonce, identity_nonce = uuid.uuid4().hex * 2, uuid.uuid4().hex * 2
            email_ticket, identity_ticket = email_id+'.'+email_nonce, identity_id+'.'+identity_nonce
            for flow_id, nonce, purpose, target, context in [
                (email_id, email_nonce, 'SIGNUP_READY', digest(email), None),
                (identity_id, identity_nonce, 'SIGNUP_IDENTITY_READY', reference,
                    {'credential_hash':digest(email_ticket),'reference':reference,'phone':phone})]:
                db.add(models.AccountChallenge(id=flow_id, purpose=purpose, target_hash=digest(target),
                    request_hash=digest('concurrency-fixture'), code_hash=digest(flow_id+nonce), context=context,
                    expires_at=datetime.utcnow()+timedelta(minutes=5)))
                flow_ids.append(flow_id)
            payloads.append(SignupInput(email=email,password='Test-password-123!',nickname='한사람',region_id=region_id,
                email_ticket=email_ticket,identity_ticket=identity_ticket,terms_accepted=True,privacy_accepted=True,policy_version=POLICY_VERSION))
        db.commit()
    barrier = Barrier(2)
    def run(payload):
        with Session(engine) as db:
            barrier.wait(timeout=10)
            try:
                signup(payload, db)
                return 200
            except HTTPException as error:
                db.rollback()
                return error.status_code
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            assert sorted(executor.map(run,payloads)) == [200,409]
        with Session(engine) as db:
            assert db.query(models.User).filter_by(identity_reference_hash=reference).count() == 1
    finally:
        with Session(engine) as db:
            db.query(models.AccountChallenge).filter(models.AccountChallenge.id.in_(flow_ids)).delete(synchronize_session=False)
            db.query(models.User).filter_by(identity_reference_hash=reference).delete(synchronize_session=False)
            db.commit()


def test_activity_cancel_racing_approval_never_repeats_reward(committed_rows, committed_reviewer):
    from app.routers import volunteers
    user_id, _, _, _, region_id = committed_rows
    with Session(engine) as db:
        vol = models.Volunteer(title='취소 경합', content='test', location='용인', capacity=10,
            user_id=committed_reviewer, region_id=region_id, activity_type='OFFICIAL', reward_point=30,
            start_date=datetime.utcnow()-timedelta(days=1), end_date=datetime.utcnow()+timedelta(days=1))
        db.add(vol); db.flush()
        db.add(models.VolunteerApplication(volunteer_id=vol.id, user_id=user_id))
        cert = models.VolunteerCertification(volunteer_id=vol.id, user_id=user_id, content='완료', status='PENDING')
        db.add(cert); db.commit()
        vol_id, cert_id = vol.id, cert.id
    barrier = Barrier(2)
    def run(approve):
        with Session(engine) as db:
            user = db.get(models.User, user_id)
            barrier.wait(timeout=10)
            try:
                if approve:
                    from types import SimpleNamespace
                    volunteers.approve_certification(cert_id, db, SimpleNamespace(id=committed_reviewer, is_admin=True))
                else:
                    volunteers.cancel_volunteer_application(vol_id, db, user)
                return 200
            except HTTPException as error:
                db.rollback()
                return error.status_code
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = list(executor.map(run, (True, False)))
        assert outcomes in ([200, 400], [404, 200])
        with Session(engine) as db:
            user = db.get(models.User, user_id)
            assert user.total_point in (100, 130)
            if outcomes[1] == 200:
                volunteers.apply_volunteer(vol_id, db, user)
                db.get(models.Volunteer, vol_id).end_date = datetime.utcnow()-timedelta(seconds=1)
                db.commit()
                volunteers.create_certification_with_file(vol_id, '다시 참여', None, db, user)
                cert = db.query(models.VolunteerCertification).filter_by(volunteer_id=vol_id).one()
                from types import SimpleNamespace
                volunteers.approve_certification(cert.id, db, SimpleNamespace(id=committed_reviewer, is_admin=True))
            assert user.total_point == 130
            assert db.query(models.PointHistory).filter_by(user_id=user_id).count() == 1
    finally:
        with Session(engine) as db:
            db.query(models.VolunteerCertification).filter_by(volunteer_id=vol_id).delete()
            db.query(models.VolunteerApplication).filter_by(volunteer_id=vol_id).delete()
            db.query(models.Volunteer).filter_by(id=vol_id).delete()
            db.commit()


@pytest.fixture
def committed_reviewer(committed_rows):
    with Session(engine) as db:
        reviewer = models.User(region_id=committed_rows[-1], is_admin=True)
        db.add(reviewer); db.commit(); reviewer_id = reviewer.id
    try:
        yield reviewer_id
    finally:
        with Session(engine) as db:
            db.query(models.MissionVerification).filter_by(reviewed_by=reviewer_id).update({'reviewed_by':None})
            db.query(models.User).filter_by(id=reviewer_id).delete()
            db.commit()


@pytest.mark.parametrize('actions',[('edit','approve'),('edit','reject'),('approve','reject'),('approve','approve'),('create','create')])
def test_report_mutations_serialize_state_and_reward(committed_rows,committed_reviewer,actions):
    from types import SimpleNamespace
    from app.routers import volunteers
    user_id,_,_,_,region_id=committed_rows
    with Session(engine) as db:
        vol=models.Volunteer(title='보고서 동시 처리',content='test',location='용인',capacity=3,
            user_id=user_id,region_id=region_id,activity_type='OFFICIAL',reward_point=30,
            start_date=datetime.utcnow()-timedelta(days=2),end_date=datetime.utcnow()-timedelta(days=1))
        db.add(vol);db.flush();vol_id=vol.id;cert_id=None
        if actions[0]!='create':
            cert=models.VolunteerCertification(volunteer_id=vol_id,user_id=user_id,content='first',status='PENDING')
            db.add(cert);db.flush();cert_id=cert.id
        db.commit()
    barrier=Barrier(2)
    def run(action):
        with Session(engine) as db:
            user=db.get(models.User,user_id)
            reviewer=SimpleNamespace(id=committed_reviewer,is_admin=True)
            barrier.wait(timeout=10)
            try:
                if action=='edit':volunteers.save_certification(vol_id,'edited',None,1,db,user)
                elif action=='create':volunteers.save_certification(vol_id,'first',None,None,db,user)
                elif action=='approve':volunteers.approve_certification(cert_id,db,reviewer,revision=1)
                else:volunteers.reject_certification(cert_id,reason='자료 보완',db=db,current_user=reviewer,revision=1)
                return 200
            except HTTPException as error:
                db.rollback();return error.status_code
    try:
        with ThreadPoolExecutor(max_workers=2) as executor:outcomes=list(executor.map(run,actions))
        assert outcomes.count(200)==1 and all(code in (200,400,409) for code in outcomes)
        with Session(engine) as db:
            cert=db.query(models.VolunteerCertification).filter_by(volunteer_id=vol_id).one()
            approved=cert.status=='APPROVED'
            assert db.get(models.User,user_id).total_point==100+(30 if approved else 0)
            assert db.query(models.PointHistory).filter_by(user_id=user_id).count()==int(approved)
            assert db.query(models.PointLog).filter_by(user_id=user_id).count()==int(approved)
            assert cert.reward_processed==approved
            if approved:assert cert.content=='first'
            if cert.status=='REJECTED':assert cert.reject_reason=='자료 보완' and cert.resubmission_deadline>cert.reviewed_at
    finally:
        with Session(engine) as db:
            db.query(models.VolunteerCertification).filter_by(volunteer_id=vol_id).delete()
            db.query(models.Volunteer).filter_by(id=vol_id).delete();db.commit()
