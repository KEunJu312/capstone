import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models import Product
from app.routers import shop


@pytest.mark.parametrize('target,other,sync', [
    ('COUPON', 'LOCAL', shop.sync_coupons_logic),
    ('LOCAL', 'COUPON', shop.sync_locals_logic),
])
def test_sync_keeps_same_name_other_category_unchanged(monkeypatch, target, other, sync):
    engine = create_engine('sqlite:///:memory:')
    Product.__table__.create(engine)
    monkeypatch.setattr(shop, 'fetch_catalog', lambda _: [dict(
        title='같은 이름', price=2, description='수집 상품', thumbnail='https://example.test/a.png')])
    try:
        with Session(engine) as db:
            preserved = Product(name='같은 이름', category=other, price=999, is_active=False)
            db.add(preserved)
            db.commit()
            assert sync(db) == 1
            db.refresh(preserved)
            assert preserved.price == 999
            assert preserved.is_active is False
            result = db.query(Product).filter_by(name='같은 이름', category=target).one()
            assert result.price == 200 and result.is_active is True
            assert sync(db) == 1
            assert db.query(Product).count() == 2
    finally:
        engine.dispose()


def test_competing_sync_rejected_before_provider_call(monkeypatch):
    from unittest.mock import Mock
    from fastapi import HTTPException
    db = Mock()
    db.get_bind.return_value.dialect.name = 'postgresql'
    db.execute.return_value.scalar.return_value = False
    provider = Mock()
    monkeypatch.setattr(shop, 'fetch_catalog', provider)
    for sync in (shop.sync_coupons_logic, shop.sync_locals_logic):
        with pytest.raises(HTTPException) as error:
            sync(db)
        assert error.value.status_code == 409
    provider.assert_not_called()


def test_postgres_catalog_lock_releases_after_transaction():
    from app.database import engine
    from sqlalchemy import text
    from fastapi import HTTPException
    with engine.connect() as first, engine.connect() as second:
        transaction = first.begin()
        try:
            first.execute(text('SELECT pg_advisory_xact_lock(83172642)'))
            with Session(bind=second) as db:
                with pytest.raises(HTTPException) as error:
                    shop.lock_catalog_sync(db)
                assert error.value.status_code == 409
                db.rollback()
                transaction.rollback()
                shop.lock_catalog_sync(db)
                db.rollback()
        finally:
            if transaction.is_active:
                transaction.rollback()
