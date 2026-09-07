from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Post, User
from app.schemas import PostCreate, PostResponse
from app.security import get_current_user

router = APIRouter(prefix="/posts", tags=["Posts"])

# 1. 글 작성 (로그인 필수: 토큰 필요)
@router.post("", response_model=PostResponse, status_code=status.HTTP_201_CREATED)
def create_post(
    post_in: PostCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 로그인한 유저의 지역 ID를 자동으로 글에 연결
    new_post = Post(
        title=post_in.title,
        content=post_in.content,
        user_id=current_user.id,
        region_id=current_user.region_id
    )
    db.add(new_post)
    db.commit()
    db.refresh(new_post)
    return new_post

# 2. 지역별 게시글 목록 조회 (최신순)
@router.get("", response_model=List[PostResponse])
def get_posts(
    region_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    query = db.query(Post)
    if region_id:
        query = query.filter(Post.region_id == region_id)
    return query.order_by(Post.created_at.desc()).all()

# 3. 게시글 상세 조회
@router.get("/{post_id}", response_model=PostResponse)
def get_post(post_id: int, db: Session = Depends(get_db)):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")
    return post