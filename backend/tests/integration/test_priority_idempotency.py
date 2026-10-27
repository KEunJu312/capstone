from app import models as m
from app.security import create_access_token


def auth(user, key=None):
    headers={'Authorization':'Bearer '+create_access_token({'sub':str(user.id)})}
    if key: headers['Idempotency-Key']=key
    return headers


def product(db, price=30):
    item=m.Product(name='쿠폰',description='설명',price=price,is_active=True)
    db.add(item);db.flush()
    return item


def test_buy_requires_key_replays_and_rejects_reuse(client,db_session,user_factory):
    user=user_factory(total_point=100)
    item=product(db_session)
    endpoint=f'/shop/products/{item.id}/buy'
    assert client.post(endpoint,headers=auth(user)).status_code==422
    headers=auth(user,'purchase-test-unique-key')
    first=client.post(endpoint,headers=headers)
    second=client.post(endpoint,headers=headers)
    assert first.status_code==second.status_code==200 and first.json()==second.json()
    db_session.refresh(user)
    assert user.total_point==70
    assert db_session.query(m.Purchase).filter_by(user_id=user.id).count()==1
    assert db_session.query(m.IdempotencyRecord).filter_by(user_id=user.id).count()==1
    another=product(db_session)
    assert client.post(f'/shop/products/{another.id}/buy',headers=headers).status_code==409
    # An intentional new purchase uses a new key.
    assert client.post(endpoint,headers=auth(user,'second-intent-unique-key')).status_code==200
    db_session.refresh(user)
    assert user.total_point==40


def test_coupon_deduction_replays_without_double_spending(client,db_session,user_factory):
    owner=user_factory()
    admin=user_factory(email='cashier@example.test',is_admin=True)
    item=product(db_session)
    coupon=m.Purchase(user_id=owner.id,product_id=item.id,total_amount=100,remaining_balance=100,is_used=False)
    db_session.add(coupon);db_session.flush()
    endpoint=f'/shop/coupons/barcode/MOYEO-COUPON-{coupon.id}/deduct'
    headers=auth(admin,'deduction-test-unique-key')
    first=client.patch(endpoint,headers=headers,json={'deduct_amount':30})
    second=client.patch(endpoint,headers=headers,json={'deduct_amount':30})
    assert first.status_code==second.status_code==200 and first.json()==second.json()
    db_session.refresh(coupon)
    assert coupon.remaining_balance==70
    assert client.patch(endpoint,headers=headers,json={'deduct_amount':40}).status_code==409


def test_replay_keys_are_scoped_to_authenticated_actor(client,db_session,user_factory):
    first=user_factory(total_point=100)
    second=user_factory(email='second-buyer@example.test',total_point=100)
    item=product(db_session)
    for user in (first,second):
        assert client.post(f'/shop/products/{item.id}/buy',headers=auth(user,'shared-browser-key')).status_code==200
    assert db_session.query(m.Purchase).filter(m.Purchase.user_id.in_([first.id,second.id])).count()==2
