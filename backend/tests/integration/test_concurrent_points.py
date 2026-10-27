"""Real PostgreSQL transactions; only run-scoped rows are committed/removed."""
import uuid
from datetime import datetime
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


def test_concurrent_purchase_cannot_overspend(committed_rows):
    user_id, product_id, *_ = committed_rows
    assert race(lambda db: buy_product(product_id,db,db.get(models.User,user_id))) == [200,400]
    with Session(engine) as db:
        assert db.get(models.User,user_id).total_point == 40
        assert db.query(models.Purchase).filter_by(user_id=user_id).count()==1
        assert db.query(models.PointHistory).filter_by(user_id=user_id).one().amount==-60


def test_concurrent_approval_only_rewards_once(committed_rows):
    from types import SimpleNamespace
    user_id,_,verification_id,*_ = committed_rows
    assert race(lambda db: approve_mission(verification_id,db,SimpleNamespace(id=user_id,is_admin=True))) == [200,400]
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
    from app.routers.auth import signup
    from app.schemas import UserCreate
    *_,region_id=committed_rows
    email='race-'+uuid.uuid4().hex+'@example.test'
    try:
        results=race(lambda db: signup(UserCreate(email=email.upper(),password='Test-password-123!',
            nickname='중복가입',region_id=region_id),db))
        assert results[0]==200 and results[1] in (400,409)
        with Session(engine) as db:
            assert db.query(models.User).filter_by(email=email).count()==1
    finally:
        with Session(engine) as db:
            db.query(models.User).filter_by(email=email).delete(synchronize_session=False)
            db.commit()
