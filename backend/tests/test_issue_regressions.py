import os

os.environ["DATABASE_URL"] = "sqlite://"

from datetime import datetime

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base
from app.main import get_community_dragon_status
from app.models import (
    DailyMission,
    MissionVerification,
    Notification,
    PointHistory,
    PointLog,
    Product,
    Purchase,
    Region,
    User,
)
from app.routers import missions, shop, users
from app.schemas import NicknameUpdateRequest


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    session_factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    session = session_factory()

    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def add_user(db_session, *, total_point=0, is_admin=False):
    region = db_session.query(Region).first()
    if region is None:
        region = Region(name="경기도 용인시 기흥구")
    user = User(region=region, total_point=total_point, is_admin=is_admin)
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    user.email_verified_at = user.phone_verified_at = user.residence_verified_at = datetime.utcnow()
    user.identity_reference_hash = f"{user.id:064x}"
    user.residence_region_id = user.region_id
    db_session.commit()
    return user


def create_pending_mission_verification(db_session):
    resident = add_user(db_session, total_point=5000)
    admin = add_user(db_session, is_admin=True)
    mission = DailyMission(
        title="동네 산책",
        description="동네를 산책합니다.",
        reward_points=300,
        mission_date="2026-10-13",
        is_active=True,
    )
    db_session.add(mission)
    db_session.flush()
    verification = MissionVerification(
        mission_id=mission.id,
        user_id=resident.id,
        photo_url="/test/mission.png",
        mission_date=mission.mission_date,
        status="PENDING",
    )
    db_session.add(verification)
    db_session.commit()
    return resident, admin, verification


def test_mission_approval_awards_points_and_records_dragon_log(db_session):
    resident, admin, verification = create_pending_mission_verification(db_session)
    result = missions.approve_mission(verification.id, db_session, admin)

    db_session.refresh(resident)
    assert result["status"] == "success"
    assert resident.total_point == 5300
    assert db_session.query(PointHistory).filter_by(user_id=resident.id).one().amount == 300
    assert db_session.query(PointLog).filter_by(user_id=resident.id).one().amount == 300
    assert db_session.query(Notification).filter_by(user_id=resident.id).count() == 1


def test_mission_duplicate_approval_is_rejected_without_extra_points(db_session):
    resident, admin, verification = create_pending_mission_verification(db_session)
    first_result = missions.approve_mission(verification.id, db_session, admin)
    assert first_result["status"] == "success"

    with pytest.raises(HTTPException) as error:
        missions.approve_mission(verification.id, db_session, admin)

    assert error.value.status_code == 400
    db_session.refresh(resident)
    assert resident.total_point == 5300
    assert db_session.query(PointHistory).filter_by(user_id=resident.id).count() == 1
    assert db_session.query(PointLog).filter_by(user_id=resident.id).count() == 1
    assert db_session.query(Notification).filter_by(user_id=resident.id).count() == 1


@pytest.mark.parametrize(
    ("earned_points", "spent_points", "expected_energy"),
    [(1700, -900, 1700), (100, -500, 100)],
)
def test_dragon_energy_preserves_earned_progress_after_time_and_spending(
    db_session, monkeypatch, earned_points, spent_points, expected_energy
):
    add_user(db_session)
    db_session.add_all(
        [
            PointLog(user_id=1, amount=earned_points, description="미션 보상"),
            PointLog(user_id=1, amount=spent_points, description="포인트 사용"),
        ]
    )
    db_session.commit()

    class FixedDateTime(datetime):
        @classmethod
        def utcnow(cls):
            return cls(2026, 10, 13)

    monkeypatch.setattr("app.main.datetime", FixedDateTime)

    result = get_community_dragon_status(db_session)

    assert result == {
        "current_dragon_point": expected_energy,
        "total_earned_all_time": earned_points,
        "decay_penalty_applied": 0,
    }


@pytest.mark.parametrize(
    ("balance", "price", "expected_balance"),
    [(5000, 3000, 2000), (3000, 3000, 0)],
)
def test_product_purchase_deducts_exact_price_and_creates_coupon(
    db_session, balance, price, expected_balance
):
    user = add_user(db_session, total_point=balance)
    product = Product(
        name="테스트 쿠폰",
        description="회귀 테스트",
        price=price,
        category="COUPON",
    )
    db_session.add(product)
    db_session.commit()

    result = shop.buy_product(product.id, db_session, user)

    db_session.refresh(user)
    purchase = db_session.query(Purchase).filter_by(user_id=user.id).one()
    point_history = db_session.query(PointHistory).filter_by(user_id=user.id).one()
    assert result["message"] == "성공적으로 교환되었습니다."
    assert user.total_point == expected_balance
    assert point_history.amount == -price
    assert purchase.total_amount == price
    assert purchase.remaining_balance == price
    assert purchase.is_used is False


def test_product_purchase_rejects_insufficient_points_without_side_effects(db_session):
    user = add_user(db_session, total_point=2999)
    product = Product(
        name="테스트 쿠폰",
        description="회귀 테스트",
        price=3000,
        category="COUPON",
    )
    db_session.add(product)
    db_session.commit()

    with pytest.raises(HTTPException) as error:
        shop.buy_product(product.id, db_session, user)

    assert error.value.status_code == 400
    db_session.refresh(user)
    assert user.total_point == 2999
    assert db_session.query(Purchase).count() == 0
    assert db_session.query(PointHistory).count() == 0


def test_user_can_change_nickname_and_timestamp_is_saved(db_session):
    user = add_user(db_session)

    result = users.update_my_nickname(
        NicknameUpdateRequest(nickname="새로운 주민"),
        db_session,
        user,
    )

    db_session.refresh(user)
    assert result["nickname"] == "새로운 주민"
    assert user.nickname == "새로운 주민"
    assert user.nickname_updated_at is not None


def test_user_cannot_change_nickname_within_30_days(db_session):
    user = add_user(db_session)
    user.nickname_updated_at = datetime.utcnow()
    db_session.commit()

    with pytest.raises(HTTPException) as error:
        users.update_my_nickname(
            NicknameUpdateRequest(nickname="새로운 주민"),
            db_session,
            user,
        )

    assert error.value.status_code == 400
    assert "30일마다" in error.value.detail


def test_withdrawing_user_deletes_account_and_unlinks_point_log(db_session, tmp_path, monkeypatch):
    from app.services import withdrawals
    monkeypatch.setattr(withdrawals, "REPORT", tmp_path / "withdrawals.xlsx")
    user = add_user(db_session)
    point_log = PointLog(
        user_id=user.id,
        amount=100,
        description="미션 보상",
    )
    notification = Notification(user_id=user.id, message="알림")
    db_session.add_all([point_log, notification])
    db_session.commit()

    from app.services.withdrawals import WithdrawalInput
    result = users.withdraw_my_account(WithdrawalInput(reason="NOT_USING", acknowledged=True, confirmation="탈퇴"), db_session, user)

    assert result["message"].startswith("회원 탈퇴가 완료되었습니다.")
    assert db_session.query(User).filter_by(id=user.id).first() is None
    db_session.refresh(point_log)
    assert point_log.user_id is None
    assert db_session.query(Notification).filter_by(user_id=user.id).count() == 0
