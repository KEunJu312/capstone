from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from app.database import get_db
from app.models import Product, Purchase, User, PointHistory
from app.schemas import ProductCreate, ProductResponse
from app.security import get_current_user
from datetime import datetime
import requests

router = APIRouter(prefix="/shop", tags=["Shop"])

# 1. 상품 목록 조회
# 기존의 상품 조회 API를 찾아서 아래처럼 .filter(Product.is_active == True) 를 꼭 추가해 줘!
@router.get("/products", response_model=List[ProductResponse])
def get_products(db: Session = Depends(get_db)):
    # 👇 is_active가 True(활성화)인 상품들만 화면에 보여지도록 필터링
    return db.query(Product).filter(Product.is_active == True).order_by(Product.id.desc()).all()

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

# 5. 상품 수정 (관리자 전용)
@router.put("/products/{product_id}", response_model=ProductResponse)
def update_product(product_id: int, product: ProductCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.id != 1: raise HTTPException(status_code=403, detail="관리자만 수정 가능합니다.")
    db_product = db.query(Product).filter(Product.id == product_id).first()
    if not db_product: raise HTTPException(status_code=404, detail="상품을 찾을 수 없습니다.")
    
    db_product.name = product.name
    db_product.description = product.description
    db_product.price = product.price
    db_product.image_url = product.image_url
    db_product.category = product.category # 카테고리 업데이트
    db.commit()
    db.refresh(db_product)
    return db_product

# --- [내부 로직] 동기화 함수들 ---
def sync_coupons_logic(db: Session):
    res = requests.get("https://dummyjson.com/products/category/beauty?limit=5")
    res.raise_for_status()
    
    # 1. 기존 쿠폰 상품들은 삭제(Delete)하지 않고, 화면에서 숨김(is_active = False) 처리!
    db.query(Product).filter(Product.category == "COUPON").update({"is_active": False})
    
    added = 0
    for item in res.json().get("products", []):
        # 2. 혹시 이름이 같은 상품이 이미 DB에 존재한다면?
        existing = db.query(Product).filter(Product.name == item["title"]).first()
        if existing:
            # 정보를 최신화하고 다시 화면에 노출(True) 처리!
            existing.price = int(item["price"] * 100)
            existing.image_url = item["thumbnail"]
            existing.is_active = True
        else:
            # 아예 처음 보는 상품이면 새로 생성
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
    res = requests.get("https://dummyjson.com/products/category/groceries?limit=5")
    res.raise_for_status()
    
    # 특산물 상품 숨김(is_active = False) 처리
    db.query(Product).filter(Product.category == "LOCAL").update({"is_active": False})
    
    added = 0
    for item in res.json().get("products", []):
        existing = db.query(Product).filter(Product.name == item["title"]).first()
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


# --- [API 엔드포인트] 관리자가 수동으로 버튼 누를 때 ---
@router.post("/products/sync/coupons")
def sync_coupons_api(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.id != 1: raise HTTPException(status_code=403, detail="관리자만 접근 가능합니다.")
    try:
        added = sync_coupons_logic(db)
        return {"message": f"쿠폰 API 연동 완료! {added}개의 새 쿠폰이 추가되었습니다."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/products/sync/locals")
def sync_locals_api(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.id != 1: raise HTTPException(status_code=403, detail="관리자만 접근 가능합니다.")
    try:
        added = sync_locals_logic(db)
        return {"message": f"특산물 API 연동 완료! {added}개의 새 특산물이 추가되었습니다."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
# 마이페이지용: 나의 활동 내역 가져오기
@router.get("/my/activity")
def get_my_activity(
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    # 내가 쓴 모든 글 가져오기
    my_posts = db.query(Post).filter(Post.user_id == current_user.id).order_by(Post.created_at.desc()).all()
    
    # 내가 쓴 모든 댓글 가져오기
    my_comments = db.query(Comment).filter(Comment.user_id == current_user.id).order_by(Comment.created_at.desc()).all()

    # 프론트엔드에서 편하게 쓰도록 카테고리별로 분리해서 보내줍니다
    general_posts = [post for post in my_posts if post.post_type == "GENERAL"]
    issue_posts = [post for post in my_posts if post.post_type == "ISSUE"]

    return {
        "stats": {
            "general_count": len(general_posts),
            "issue_count": len(issue_posts),
            "comment_count": len(my_comments)
        },
        "general_posts": general_posts,
        "issue_posts": issue_posts,
        "comments": my_comments
    }