from app.permissions import has_permission, permission_dependency
from app.security import require_community_access
from fastapi import APIRouter, Depends, HTTPException, Header, Query
from sqlalchemy import text
from sqlalchemy.orm import Session
from typing import List
from app.database import get_db
from app.models import Product, Purchase, User, PointHistory, Post, Comment
from app.schemas import ProductCreate, ProductResponse
from app.security import get_current_user
from datetime import datetime
import requests
import random
from app.dependencies import get_current_admin
from pydantic import Field, BaseModel # 🌟 바코드 차감 금액 요청 처리를 위해 추가

from app.services.idempotency import fingerprint, replay, remember

router = APIRouter(prefix="/shop", tags=["Shop"])

class DeductRequest(BaseModel):
    deduct_amount: int = Field(gt=0, le=1000000000)

# 1. 상품 목록 조회
@router.get("/products", response_model=List[ProductResponse])
def get_products(db: Session = Depends(get_db)):
    return db.query(Product).filter(Product.is_active == True).order_by(Product.id.desc()).all()

# 2. 상품 등록 (관리자 전용)
@router.post("/products", response_model=ProductResponse)
def create_product(product: ProductCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if not has_permission(current_user, "shop.manage"): raise HTTPException(status_code=403, detail="관리자만 등록 가능합니다.")
    new_product = Product(**product.dict())
    db.add(new_product)
    db.commit()
    db.refresh(new_product)
    return new_product

# 3. 상품 교환 (포인트 차감) - 🌟 쿠폰 초기 잔액 설정 추가
@router.post("/products/{product_id}/buy")
def buy_product_api(product_id: int,
    idempotency_key: str = Header(..., alias='Idempotency-Key', min_length=8, max_length=128),
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return buy_product(product_id, db, current_user, idempotency_key)


def buy_product(product_id, db, current_user, idempotency_key=None):
    current_user = db.query(User).filter(User.id == current_user.id).populate_existing().with_for_update().one()
    request_hash = fingerprint('buy', product_id)
    previous = replay(db, current_user.id, idempotency_key, request_hash)
    if previous is not None:
        return previous
    require_community_access(current_user)
    product = db.query(Product).filter(Product.id == product_id).populate_existing().with_for_update().first()
    if not product: raise HTTPException(status_code=404, detail="상품을 찾을 수 없습니다.")
    
    if not product.is_active or product.price is None or product.price <= 0:
        raise HTTPException(status_code=400, detail="교환할 수 없는 상품입니다.")
    if current_user.total_point < product.price:
        raise HTTPException(status_code=400, detail="포인트가 부족합니다.")
        
    current_user.total_point -= product.price
    
    ph = PointHistory(user_id=current_user.id, amount=-product.price, description=f"상품 교환: {product.name}")
    db.add(ph)
    
    # 🌟 수정된 부분: 10만 원 고정이 아닌, 실제 상품의 가격(product.price)을 쿠폰 금액으로 설정
    initial_amount = product.price
    
    purchase = Purchase(
        user_id=current_user.id, 
        product_id=product.id,
        total_amount=initial_amount,      # 👈 구입한 가격이 총액이 됨
        remaining_balance=initial_amount  # 👈 구입한 가격이 초기 잔액이 됨
    )
    db.add(purchase)
    
    result = {"message": "성공적으로 교환되었습니다."}
    remember(db, current_user.id, idempotency_key, request_hash, result)
    db.commit()
    return result

# 4. 내 쿠폰함 조회 - 🌟 반환 필드에 잔액 및 user_id 추가
@router.get("/my-coupons")
def get_my_coupons(db: Session = Depends(get_db), current_user: User = Depends(get_current_user), page: int = Query(1, ge=1), limit: int = Query(100, ge=1, le=100)):
    purchases = (db.query(Purchase, Product).outerjoin(Product, Product.id == Purchase.product_id)
        .filter(Purchase.user_id == current_user.id).order_by(Purchase.created_at.desc(), Purchase.id.desc())
        .offset((page - 1) * limit).limit(limit).all())
    result = []
    for p, prod in purchases:
        result.append({
            "id": p.id,
            "user_id": p.user_id,
            "name": prod.name if prod else "삭제된 상품",
            "description": prod.description if prod else "",
            "price": prod.price if prod else 0,
            "image_url": prod.image_url if prod else None,
            "created_at": p.created_at,
            "is_used": p.is_used,
            "total_amount": p.total_amount,
            "remaining_balance": p.remaining_balance
        })
    return result

# 5. 상품 수정 (관리자 전용)
@router.put("/products/{product_id}", response_model=ProductResponse)
def update_product(product_id: int, product: ProductCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if not has_permission(current_user, "shop.manage"): raise HTTPException(status_code=403, detail="관리자만 수정 가능합니다.")
    db_product = db.query(Product).filter(Product.id == product_id).populate_existing().with_for_update().first()
    if not db_product: raise HTTPException(status_code=404, detail="상품을 찾을 수 없습니다.")
    db_product.name = product.name; db_product.description = product.description; db_product.price = product.price; db_product.image_url = product.image_url; db_product.category = product.category
    db.commit()
    db.refresh(db_product)
    return db_product

def lock_catalog_sync(db):
    # One transaction lock shared by manual and scheduled catalogue writers.
    if db.get_bind().dialect.name == "postgresql":
        acquired = db.execute(text("SELECT pg_try_advisory_xact_lock(83172642)")).scalar()
        if not acquired:
            raise HTTPException(409, "상품 동기화가 이미 진행 중입니다. 잠시 후 다시 시도해 주세요.")


# --- [내부 로직] 동기화 함수들 ---
def fetch_catalog(skip_amount):
    try:
        res = requests.get(f"https://dummyjson.com/products?limit=15&skip={skip_amount}", timeout=(3, 10))
        res.raise_for_status()
        items = res.json()['products']
        if not isinstance(items, list) or not items or len(items) > 15:
            raise ValueError('Invalid catalogue size')
        for item in items:
            if (not isinstance(item, dict) or not isinstance(item.get('title'), str)
                    or not item['title'].strip() or not isinstance(item.get('description'), str)
                    or not isinstance(item.get('thumbnail'), str)
                    or isinstance(item.get('price'), bool)
                    or not isinstance(item.get('price'), (int, float))
                    or not 0 < item['price'] * 100 <= 1000000000
                    or int(item['price'] * 100) < 1):
                raise ValueError('Invalid catalogue product')
        return items
    except (requests.RequestException, ValueError, KeyError, TypeError, OverflowError):
        raise HTTPException(502, '외부 상품 정보를 가져오지 못했습니다.') from None


def sync_coupons_logic(db: Session):
    lock_catalog_sync(db)
    skip_amount = random.randint(0, 80)
    items = fetch_catalog(skip_amount)
    
    db.query(Product).filter(Product.category == "COUPON").update({"is_active": False})
    existing_products = {p.name: p for p in db.query(Product).filter(Product.category == "COUPON", Product.name.in_([item["title"] for item in items])).all()}
    
    added = 0
    for item in items:
        existing = existing_products.get(item["title"])
        if existing:
            existing.price = int(item["price"] * 100)
            existing.image_url = item["thumbnail"]
            existing.is_active = True
        else:
            db.add(Product(
                name=item["title"],
                description=item["description"][:50] + "...",
                price=int(item["price"] * 100),
                image_url=item["thumbnail"],
                category="COUPON",
                is_active=True
            ))
        added += 1
    db.commit()
    return added

def sync_locals_logic(db: Session):
    lock_catalog_sync(db)
    skip_amount = random.randint(81, 160)
    items = fetch_catalog(skip_amount)
    
    db.query(Product).filter(Product.category == "LOCAL").update({"is_active": False})
    existing_products = {p.name: p for p in db.query(Product).filter(Product.category == "LOCAL", Product.name.in_([item["title"] for item in items])).all()}
    
    added = 0
    for item in items:
        existing = existing_products.get(item["title"])
        if existing:
            existing.price = int(item["price"] * 100)
            existing.image_url = item["thumbnail"]
            existing.is_active = True
        else:
            db.add(Product(
                name=item["title"],
                description=item["description"][:50] + "...",
                price=int(item["price"] * 100),
                image_url=item["thumbnail"],
                category="LOCAL",
                is_active=True
            ))
        added += 1
    db.commit()
    return added

# API 엔드포인트 관리자 수동 연동
@router.post("/products/sync/coupons", status_code=202)
def sync_coupons_api(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if not has_permission(current_user, "shop.manage"): raise HTTPException(status_code=403, detail="관리자만 접근 가능합니다.")
    from app.services.pipeline import enqueue
    from datetime import datetime
    job = enqueue(db, "COUPONS", "manual:COUPONS:" + datetime.utcnow().strftime("%Y-%m-%dT%H:%M"), current_user.id)
    return {"job_id": job.id, "status": job.status, "message": "동기화 작업을 접수했습니다. 완료까지 잠시 기다려 주세요."}

@router.post("/products/sync/locals", status_code=202)
def sync_locals_api(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if not has_permission(current_user, "shop.manage"): raise HTTPException(status_code=403, detail="관리자만 접근 가능합니다.")
    from app.services.pipeline import enqueue
    from datetime import datetime
    job = enqueue(db, "LOCALS", "manual:LOCALS:" + datetime.utcnow().strftime("%Y-%m-%dT%H:%M"), current_user.id)
    return {"job_id": job.id, "status": job.status, "message": "동기화 작업을 접수했습니다. 완료까지 잠시 기다려 주세요."}
    
# 마이페이지용: 나의 활동 내역 가져오기
@router.get("/my/activity")
def get_my_activity(
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    from sqlalchemy import func
    posts = db.query(Post).filter(Post.user_id == current_user.id)
    comments = db.query(Comment).filter(Comment.user_id == current_user.id, Comment.deleted.is_(False))
    counts = dict(posts.with_entities(Post.post_type, func.count(Post.id)).group_by(Post.post_type).all())
    return {"stats": {"general_count": counts.get("GENERAL", 0), "issue_count": counts.get("ISSUE", 0), "comment_count": comments.count()},
        "general_posts": posts.filter(Post.post_type == "GENERAL").order_by(Post.id.desc()).limit(100).all(),
        "issue_posts": posts.filter(Post.post_type == "ISSUE").order_by(Post.id.desc()).limit(100).all(),
        "comments": comments.order_by(Comment.id.desc()).limit(100).all(), "limit": 100}


@router.get("/sync-jobs/{job_id}")
def sync_status(job_id: int, db: Session = Depends(get_db), user: User = Depends(permission_dependency("shop.manage"))):
    from app.models import PipelineJob
    job = db.query(PipelineJob).filter(PipelineJob.id == job_id, PipelineJob.kind.in_(["COUPONS", "LOCALS"])).first()
    if job is None:
        raise HTTPException(404, "상품 수집 작업을 찾을 수 없습니다.")
    return {"job_id": job.id, "status": job.status, "result_count": job.result_count}


# 🌟 [새로 추가] 앱 화면용 단건 쿠폰 실시간 조회 API (폴링용)
@router.get("/my-coupons/{coupon_id}")
def get_single_my_coupon(coupon_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    p = db.query(Purchase).filter(Purchase.id == coupon_id, Purchase.user_id == current_user.id).first()
    if not p:
        raise HTTPException(status_code=404, detail="쿠폰 내역이 없습니다.")
    prod = db.query(Product).filter(Product.id == p.product_id).first()
    return {
        "id": p.id,
        "user_id": p.user_id,
        "name": prod.name if prod else "알 수 없음",
        "description": prod.description if prod else "",
        "image_url": prod.image_url if prod else None,
        "total_amount": p.total_amount,
        "remaining_balance": p.remaining_balance,
        "is_used": p.is_used
    }

# 🌟 [새로 추가] 오프라인 매장 POS기용 잔액 차감 API
@router.patch("/coupons/barcode/{barcode_value}/deduct")
def deduct_coupon_balance_api(barcode_value: str, req: DeductRequest,
    idempotency_key: str = Header(..., alias='Idempotency-Key', min_length=8, max_length=128),
    db: Session = Depends(get_db), admin: User = Depends(permission_dependency("shop.manage"))):
    return deduct_coupon_balance(barcode_value, req, db, admin, idempotency_key)


def deduct_coupon_balance(barcode_value, req, db, admin, idempotency_key=None):
    db.query(User).filter(User.id == admin.id).populate_existing().with_for_update().one()
    request_hash = fingerprint('deduct', barcode_value, req.model_dump())
    previous = replay(db, admin.id, idempotency_key, request_hash)
    if previous is not None:
        return previous
    try:
        coupon_id = int(barcode_value.split("-")[2])
    except:
        raise HTTPException(status_code=400, detail="유효하지 않은 바코드 형식입니다.")
        
    coupon = db.query(Purchase).filter(Purchase.id == coupon_id).populate_existing().with_for_update().first()
    if not coupon:
        raise HTTPException(status_code=404, detail="존재하지 않는 쿠폰입니다.")
        
    require_community_access(db.query(User).filter(User.id == coupon.user_id).populate_existing().with_for_update().one())
    if coupon.is_used:
        raise HTTPException(status_code=400, detail="이미 전액 사용 완료된 쿠폰입니다.")
        
    # 🌟 추가된 복합 결제 로직
    additional_payment = 0
    actual_deducted = req.deduct_amount
    
    if coupon.remaining_balance < req.deduct_amount:
        # 잔액보다 결제 금액이 더 큰 경우 -> 남은 잔액 모두 차감 후 사용 처리
        additional_payment = req.deduct_amount - coupon.remaining_balance
        actual_deducted = coupon.remaining_balance
        
        coupon.remaining_balance = 0
        coupon.is_used = True
        msg = f"쿠폰 잔액 전액({actual_deducted:,}원)이 소진되었습니다. 부족한 {additional_payment:,}원은 현금/카드로 결제해 주세요."
    else:
        # 잔액이 결제 금액보다 크거나 같은 경우 -> 정상 차감
        coupon.remaining_balance -= req.deduct_amount
        if coupon.remaining_balance <= 0:
            coupon.is_used = True
        msg = f"{req.deduct_amount:,}원이 정상 결제되었습니다."
        
    result = {
        "message": msg,
        "deducted_from_coupon": actual_deducted,
        "additional_payment_required": additional_payment,
        "remaining_balance": coupon.remaining_balance,
        "is_used": coupon.is_used
    }
    remember(db, admin.id, idempotency_key, request_hash, result)
    db.commit()
    return result
