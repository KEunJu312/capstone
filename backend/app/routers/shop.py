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

# 6. 외부 제휴사 API 상품 자동 동기화 (관리자 전용)
@router.post("/products/sync")
def sync_products(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.id != 1:
        raise HTTPException(status_code=403, detail="관리자만 접근할 수 있습니다.")
    
    try:
        # DummyJSON (글로벌 테스트 API)에서 10개의 상품 데이터 가져오기
        res = requests.get("https://dummyjson.com/products?limit=10")
        res.raise_for_status()
        data = res.json()
        
        added = 0
        for i, item in enumerate(data.get("products", [])):
            # 절반은 쿠폰(COUPON), 절반은 특산물(LOCAL)로 예쁘게 나누기
            category = "COUPON" if i % 2 == 0 else "LOCAL"
            
            # 달러($) 가격을 포인트(P)처럼 보이게 가공 (예: 19달러 -> 1900 P)
            price_in_points = int(item["price"] * 100)
            
            # 긴 설명은 50자로 자르기
            desc = item["description"]
            if len(desc) > 50: desc = desc[:50] + "..."
            
            product = Product(
                name=item["title"],
                description=desc,
                price=price_in_points,
                image_url=item["thumbnail"], # 제휴사에서 주는 이미지 URL 그대로 사용
                category=category
            )
            db.add(product)
            added += 1
            
        db.commit()
        return {"message": f"성공적으로 {added}개의 상품을 외부 API에서 불러왔습니다!"}
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"API 연동 에러: {str(e)}")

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