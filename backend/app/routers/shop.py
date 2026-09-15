from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from app.database import get_db
from app.models import Product, Purchase, User, PointHistory
from app.schemas import ProductCreate, ProductResponse
from app.security import get_current_user
from datetime import datetime

router = APIRouter(prefix="/shop", tags=["Shop"])

# 1. 상품 목록 조회
@router.get("/products", response_model=List[ProductResponse])
def get_products(db: Session = Depends(get_db)):
    return db.query(Product).order_by(Product.created_at.desc()).all()

# 2. 상품 등록 (관리자 전용)
@router.post("/products", response_model=ProductResponse)
def create_product(product: ProductCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.id != 1: raise HTTPException(status_code=403, detail="관리자만 등록 가능합니다.")
    new_product = Product(**product.dict())
    db.add(new_product)
    db.commit()
    db.refresh(new_product)
    return new_product

# 3. 상품 교환 (포인트 차감)
@router.post("/products/{product_id}/buy")
def buy_product(product_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product: raise HTTPException(status_code=404, detail="상품을 찾을 수 없습니다.")
    
    if current_user.total_point < product.price:
        raise HTTPException(status_code=400, detail="포인트가 부족합니다.")
        
    # 포인트 차감
    current_user.total_point -= product.price
    
    # 포인트 사용 내역 기록
    ph = PointHistory(user_id=current_user.id, amount=-product.price, description=f"상품 교환: {product.name}")
    db.add(ph)
    
    # 구매 내역(쿠폰) 기록
    purchase = Purchase(user_id=current_user.id, product_id=product.id)
    db.add(purchase)
    
    db.commit()
    return {"message": "성공적으로 교환되었습니다."}

# 4. 내 쿠폰함 조회
@router.get("/my-coupons")
def get_my_coupons(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    purchases = db.query(Purchase).filter(Purchase.user_id == current_user.id).order_by(Purchase.created_at.desc()).all()
    result = []
    for p in purchases:
        prod = db.query(Product).filter(Product.id == p.product_id).first()
        result.append({
            "id": p.id,
            "name": prod.name,
            "description": prod.description,
            "price": prod.price,
            "created_at": p.created_at,
            "is_used": p.is_used
        })
    return result