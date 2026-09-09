from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models import User, Post, Volunteer, VolunteerApplication
from app.schemas import PostResponse, VolunteerResponse
from app.security import get_current_user
from app.models import PointHistory

router = APIRouter(prefix="/users", tags=["Users"])

# 1. 내 정보 조회
@router.get("/me")
def get_my_info(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email,
        "region_id": current_user.region_id,
        "created_at": current_user.created_at,
        "total_point": current_user.total_point
    }

# 2. 내가 쓴 동네 소식 조회
@router.get("/me/posts", response_model=List[PostResponse])
def get_my_posts(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return db.query(Post).filter(Post.user_id == current_user.id).order_by(Post.created_at.desc()).all()

# 3. 내가 신청한 참여/봉사 활동 조회 (JOIN 사용)
@router.get("/me/applications", response_model=List[VolunteerResponse])
def get_my_applications(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # Volunteer 테이블과 VolunteerApplication 테이블을 연결하여 내가 신청한 활동만 가져옴
    return db.query(Volunteer).join(VolunteerApplication).filter(
        VolunteerApplication.user_id == current_user.id
    ).order_by(VolunteerApplication.created_at.desc()).all()
    
# 4. 내 포인트 획득 내역 조회 (맨 아래 추가)
@router.get("/me/points")
def get_my_points(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    histories = db.query(PointHistory).filter(PointHistory.user_id == current_user.id).order_by(PointHistory.created_at.desc()).all()
    return [{"id": h.id, "amount": h.amount, "description": h.description, "created_at": h.created_at} for h in histories]