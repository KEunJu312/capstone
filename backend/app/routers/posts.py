from app.permissions import has_permission, permission_dependency
from app.security import require_community_access
import requests, math
from app.models import Report
from app.models import IssueHistory
from datetime import datetime
from typing import List, Optional, Literal
from fastapi import APIRouter, Depends, HTTPException, status, Query, File, Form, UploadFile
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import text
from pydantic import BaseModel, ValidationError, Field, field_validator
from fastapi.exceptions import RequestValidationError
from pathlib import Path
from uuid import uuid4
from app.uploads import read_image, commit_submission, delete_post_image
from app.models import Comment
from app.models import Notification
from app.models import Volunteer
from app.models import IssueFollow
from datetime import timedelta

from app.database import get_db
# 기존 import 문을 아래처럼 수정/추가하세요.
from app.models import Post, User, Comment, PostLike, Region, IssueBrief
from app.schemas import PostCreate, PostResponse, PostDetailResponse, PostUpdate, CommentCreate, CommentResponse, PostListResponse
from app.security import get_current_user, get_optional_user, visible_authors, ensure_not_blocked
# 기존 get_current_user 옆에 get_current_admin을 추가하세요.
from app.dependencies import get_current_user, get_current_admin

router = APIRouter(prefix="/posts", tags=["Posts"])
from app.services.comments import comment_page, comment_data, reply_parent, remove_comment


def with_reaction_counts(db, posts, viewer=None):
    from sqlalchemy import func
    ids = [post.id for post in posts]
    if not ids:
        return posts
    likes = dict(db.query(PostLike.post_id, func.count(PostLike.id)).filter(PostLike.post_id.in_(ids)).group_by(PostLike.post_id).all())
    scraps = dict(db.query(IssueFollow.post_id, func.count(IssueFollow.id)).filter(IssueFollow.post_id.in_(ids)).group_by(IssueFollow.post_id).all())
    comments = dict(db.query(Comment.post_id, func.count(Comment.id)).filter(Comment.post_id.in_(ids), Comment.deleted.is_(False)).group_by(Comment.post_id).all())
    for post in posts:
        post.is_owner = bool(viewer and viewer.id == post.user_id)
        post.like_count = likes.get(post.id, 0)
        post.scrap_count = scraps.get(post.id, 0)
        post.comment_count = comments.get(post.id, 0)
        post.author_nickname = "익명 주민" if post.is_anonymous else (post.author.nickname if post.author and post.author.nickname else "동네 이웃")
    return posts

class IssueStatusUpdate(BaseModel):
    status: Literal["REVIEW", "PARTICIPATING", "RESOLVED"]
    admin_memo: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("admin_memo")
    @classmethod
    def clean_memo(cls, value):
        from app.schemas import PlainTextInput
        return PlainTextInput.plain_text(value) if value and value.strip() else value

class ReportCreate(BaseModel):
    reason: str

# 1. 글 작성 (로그인 필수: 토큰 필요)
@router.post("", response_model=PostResponse)
def create_post(
    post: PostCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return save_post(post, db, current_user)


@router.post("/with-image", response_model=PostResponse)
def create_post_with_image(
    title: str = Form(...), content: str = Form(...),
    post_type: Literal["GENERAL", "ISSUE"] = Form("GENERAL"),
    is_notice: bool = Form(False), is_anonymous: bool = Form(False),
    issue_brief: Optional[str] = Form(None),
    file: UploadFile = File(...), db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        from app.schemas import IssueBriefFields
        brief = None
        if issue_brief is not None:
            try:
                brief = IssueBriefFields.model_validate_json(issue_brief)
            except ValidationError as error:
                raise RequestValidationError([{**item, "loc": ("body", "issue_brief", *item["loc"])} for item in error.errors()]) from None
        post = PostCreate(title=title, content=content, post_type=post_type, is_notice=is_notice, is_anonymous=is_anonymous, issue_brief=brief)
    except ValidationError as error:
        raise RequestValidationError([{**item, "loc": ("body", *item["loc"])} for item in error.errors()]) from None
    return save_post(post, db, current_user, file)


def save_post(post, db, current_user, image=None):
    # 🌟 [수정] 일반 유저가 공지사항 작성을 시도하면 서버 단에서 강력 차단
    require_community_access(current_user)
    if post.is_notice and not has_permission(current_user, "posts.moderate"):
        raise HTTPException(status_code=403, detail="공지사항은 관리자만 작성할 수 있습니다.")

    image_path = None
    if image:
        data, extension = read_image(image)
        if extension not in ("jpg", "png"):
            raise HTTPException(400, "게시물 사진은 JPG·PNG 파일만 첨부할 수 있습니다.")
        image_path = Path("uploads") / f"post_{uuid4().hex}.{extension}"
        image_path.parent.mkdir(exist_ok=True)
        try:
            image_path.write_bytes(data)
        except OSError:
            image_path.unlink(missing_ok=True)
            raise HTTPException(500, "사진을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.") from None

    initial_status = "REVIEW" if post.post_type == "ISSUE" else None

    db_post = Post(
        title=post.title,
        content=post.content,
        image_url=f"/uploads/{image_path.name}" if image_path else None,
        post_type=post.post_type,      
        issue_status=initial_status,   
        user_id=current_user.id,
        region_id=current_user.region_id,
        is_notice=post.is_notice if has_permission(current_user, "posts.moderate") else False, # 🌟 id == 1 대신 is_admin 사용
        is_anonymous=post.is_anonymous
    )
    
    db.add(db_post)
    if post.issue_brief is not None:
        try:
            db.flush()
            db.add(IssueBrief(post_id=db_post.id, **post.issue_brief.model_dump(), revision=1))
        except Exception:
            db.rollback()
            if image_path:
                image_path.unlink(missing_ok=True)
            raise
    commit_submission(db, image_path)
    db.refresh(db_post)
    
    db_post.is_owner = True
    return db_post

# 2. 지역별 게시글 목록 조회 (검색 기능 추가)
@router.get("", response_model=PostListResponse)
def get_posts(
    region_id: Optional[int] = None,
    post_type: Optional[str] = None,
    issue_status: Optional[Literal["REVIEW", "PARTICIPATING", "RESOLVED"]] = None,
    search: Optional[str] = Query(None, max_length=100),
    district: Optional[Literal["기흥구", "수지구", "처인구"]] = None,
    city: Optional[Literal["용인시"]] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100), # 테스트를 위해 한 페이지에 10개씩 보이도록 설정
    db: Session = Depends(get_db),
    viewer: Optional[User] = Depends(get_optional_user),
):
    query = visible_authors(db.query(Post), Post, viewer, db)
    
    # 1. 기존 필터 유지 (지역, 카테고리, 검색어)
    if region_id:
        query = query.filter(Post.region_id == region_id)
    if city:
        from sqlalchemy import or_
        query = query.filter(Post.region.has(or_(Region.name.contains("용인시"),
            Region.name.startswith("기흥구"), Region.name.startswith("수지구"), Region.name.startswith("처인구"))))
    if district:
        query = query.filter(Post.region.has(Region.name.contains(district)))
    if post_type:
        query = query.filter(Post.post_type == post_type)
    if issue_status:
        query = query.filter(Post.post_type == "ISSUE", Post.issue_status == issue_status)
    if search:
        query = query.filter(Post.title.contains(search) | Post.content.contains(search))
        
    # 2. 공지사항 상단 배치 및 최신순 정렬
    query = query.order_by(Post.is_notice.desc(), Post.created_at.desc())
    
    # 3. 페이지네이션 계산
    total_count = query.count()
    total_pages = math.ceil(total_count / page_size) if total_count > 0 else 1
    skip = (page - 1) * page_size
    
    # 4. 데이터 자르기
    posts = with_reaction_counts(db, query.options(joinedload(Post.author), joinedload(Post.region)).offset(skip).limit(page_size).all(), viewer)
    
    return {
        "total_count": total_count,
        "total_pages": total_pages,
        "current_page": page,
        "page_size": page_size,
        "items": posts
    }
# --- [이 코드를 @router.get("/{post_id}") 바로 위쪽에 추가하세요] ---

# 메인 홈용: 좋아요가 많은 이야기 3개
@router.get("/hot", response_model=List[PostResponse])
def get_hot_issues(db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    from sqlalchemy import func
    posts = visible_authors(db.query(Post), Post, viewer, db).outerjoin(PostLike, PostLike.post_id == Post.id).filter(
        Post.post_type.in_(("GENERAL", "ISSUE"))
    ).group_by(Post.id).order_by(func.count(PostLike.id).desc(), Post.created_at.desc(), Post.id.desc()).limit(3).all()
    return with_reaction_counts(db, posts, viewer)

# ---------------------------------------------------------------
# 기존 코드 시작: @router.get("/{post_id}", response_model=PostResponse)

# 3. 게시글 상세 조회
@router.get("/{post_id}", response_model=PostDetailResponse)
def get_post(post_id: int, db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    post = db.query(Post).options(joinedload(Post.author), joinedload(Post.region)).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")

    post.author_profile_image_url = post.author.profile_image_url if post.author and not post.is_anonymous else None
    return with_reaction_counts(db, [post], viewer)[0]

# 게시글 수정 (작성자 또는 관리자 전용)
@router.patch("/{post_id}", response_model=PostResponse)
def update_post(
    post_id: int,
    post_in: PostUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_community_access(current_user)
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")
    
    # 🌟 [수정] id == 1 검사를 is_admin 으로 변경
    if post.user_id != current_user.id and not has_permission(current_user, "posts.moderate"):
        raise HTTPException(status_code=403, detail="수정 권한이 없습니다.")
    
    if post_in.title is not None:
        post.title = post_in.title
    if post_in.content is not None:
        post.content = post_in.content
    post.updated_at = datetime.utcnow()
    
    db.commit()
    db.refresh(post)
    post.is_owner = post.user_id == current_user.id
    return post

# backend/app/routers/posts.py (기존 코드 맨 아래에 추가)

@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_post(
    post_id: int,
    reason: Optional[str] = "", # 🌟 프론트에서 보낸 사유 받기
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")
    
    if post.user_id != current_user.id and not has_permission(current_user, "posts.moderate"):
        raise HTTPException(status_code=403, detail="게시글 삭제 권한이 없습니다.")

    # 🌟 관리자가 남의 글을 삭제할 경우 알림(Notification) 남기기
    if has_permission(current_user, "posts.moderate") and post.user_id != current_user.id:
        notif = Notification(
            user_id=post.user_id,
            message=f"🚨 회원님의 게시글 '{post.title[:10]}...'이(가) 관리자에 의해 삭제되었습니다. 사유: {reason}",
            link="/" # 글이 삭제되었으므로 홈으로 연결
        )
        db.add(notif)

    image_url = post.image_url
    db.delete(post)
    db.commit()
    delete_post_image(image_url)
    return None

# --- [댓글 & 공감 API 추가] ---

# 1. 특정 게시글의 댓글 목록 조회
@router.get("/{post_id}/comment-page")
def get_comment_page(post_id: int, page: int = Query(1, ge=1, le=100000), focus_id: int | None = Query(None, ge=1), db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    if not db.get(Post, post_id):
        raise HTTPException(404, "게시글을 찾을 수 없습니다.")
    return comment_page(db, Comment, Comment.post_id, post_id, viewer, page, focus_id)


@router.get("/{post_id}/comments", response_model=List[CommentResponse])
def get_comments(post_id: int, db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    # 🌟 return을 빼고 comments 변수에 담아야 아래 반복문이 실행됩니다.
    comments = visible_authors(db.query(Comment), Comment, viewer, db).options(joinedload(Comment.author)).filter(Comment.post_id == post_id).order_by(Comment.created_at.asc()).all()

    parents = {c.id: c for c in comments}
    return [{**comment_data(c, viewer, parents.get(c.parent_id)), "post_id": post_id} for c in comments]

# 2. 댓글 작성
@router.post("/{post_id}/comments", response_model=CommentResponse)
def create_comment(
    post_id: int, 
    comment_in: CommentCreate, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
    # ❌ 괄호 안에 있던 is_anonymous=comment_in.is_anonymous 삭제 완료!
):
    require_community_access(current_user)
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")
    ensure_not_blocked(db, current_user.id, post.user_id)
    parent = reply_parent(db, Comment, Comment.post_id, post_id, comment_in.parent_id, current_user)
    new_comment = Comment(
        content=comment_in.content, 
        post_id=post_id, 
        user_id=current_user.id,
        parent_id=comment_in.parent_id,
        is_anonymous=comment_in.is_anonymous  # 👈 여기에만 있으면 됩니다.
    )
    db.add(new_comment)

    # 👇 내 글에 남이 댓글을 달았을 때만 알림 전송 로직 추가
    post = db.query(Post).filter(Post.id == post_id).first()
    if post and post.user_id != current_user.id:
        new_noti = Notification(
            user_id=post.user_id,
            message=f"회원님의 글 '{post.title[:10]}...'에 새 댓글이 달렸습니다.",
            link=f"/posts/{post.id}"
        )
        db.add(new_noti)

    db.commit()
    db.refresh(new_comment)
    new_comment.is_owner = True
    return {**comment_data(new_comment, current_user, parent), "post_id": post_id}

# 3. 본인 댓글 삭제
@router.delete("/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_comment(
    comment_id: int, 
    reason: Optional[str] = "", # 🌟 프론트에서 보낸 사유 받기
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    comment = db.query(Comment).filter(Comment.id == comment_id).with_for_update().first()
    if not comment:
        raise HTTPException(status_code=404, detail="댓글을 찾을 수 없습니다.")
        
    if comment.user_id != current_user.id and not has_permission(current_user, "posts.moderate"):
        raise HTTPException(status_code=403, detail="삭제 권한이 없습니다.")
    
    # 🌟 관리자가 남의 댓글을 삭제할 경우 알림 남기기
    if has_permission(current_user, "posts.moderate") and comment.user_id != current_user.id:
        notif = Notification(
            user_id=comment.user_id,
            message=f"🚨 회원님의 댓글 '{comment.content[:10]}...'이(가) 삭제 조치되었습니다. 사유: {reason}",
            link="/"
        )
        db.add(notif)

    remove_comment(db, Comment, comment)
    db.commit()
    return None

# 4. 공감(좋아요) 토글 및 상태 조회
@router.post("/{post_id}/like")
def toggle_like(post_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(404, "게시물을 찾을 수 없습니다.")
    ensure_not_blocked(db, current_user.id, post.user_id)
    # 이미 좋아요를 눌렀는지 확인
    existing_like = db.query(PostLike).filter(PostLike.post_id == post_id, PostLike.user_id == current_user.id).first()
    
    if existing_like:
        db.delete(existing_like) # 눌러져 있으면 취소
        liked = False
    else:
        new_like = PostLike(post_id=post_id, user_id=current_user.id) # 안 눌러져 있으면 추가
        db.add(new_like)
        liked = True

        # 👇 누군가 공감을 눌렀을 때만 알림 전송 (취소할 땐 X)
        post = db.query(Post).filter(Post.id == post_id).first()
        if post and post.user_id != current_user.id:
            new_noti = Notification(
                user_id=post.user_id,
                message=f"누군가 회원님의 글 '{post.title[:10]}...'에 공감했습니다. ❤️",
                link=f"/posts/{post.id}"
            )
            db.add(new_noti)
        
    db.commit()
    
    # 총 좋아요 개수 다시 계산
    like_count = db.query(PostLike).filter(PostLike.post_id == post_id).count()
    return {"liked": liked, "like_count": like_count}

# 5. 해당 글의 총 좋아요 수와 내 좋아요 상태 조회 (화면 첫 로딩 시 사용)
@router.get("/{post_id}/like/status")
def get_like_status(post_id: int, db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    user_id = viewer.id if viewer else 0
    like_count = db.query(PostLike).filter(PostLike.post_id == post_id).count()
    liked = False
    if user_id > 0:
        liked = db.query(PostLike).filter(PostLike.post_id == post_id, PostLike.user_id == user_id).first() is not None
    return {"liked": liked, "like_count": like_count}

# 관리자 전용 이슈 상태 및 메모 변경 API
# 관리자 전용 이슈 상태 및 메모 변경 API
@router.patch("/{post_id}/status", response_model=PostResponse)
def update_issue_status(
    post_id: int,
    status_in: IssueStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    post = db.query(Post).filter(Post.id == post_id).populate_existing().with_for_update().first()
    if not post:
        raise HTTPException(404, "게시글을 찾을 수 없습니다.")
    if not has_permission(current_user, "posts.moderate"):
        raise HTTPException(403, "관리자만 이슈 상태를 변경할 수 있습니다.")
    if post.post_type != "ISSUE" or post.is_notice:
        raise HTTPException(400, "생활 의견 게시글만 상태를 변경할 수 있습니다.")
    from app.services.issue_progress import record_status, require_resolution_evidence
    if status_in.status == "RESOLVED":
        require_resolution_evidence(db, post.id)
    memo = status_in.admin_memo if status_in.admin_memo is not None else post.admin_memo
    if post.issue_status == status_in.status and post.admin_memo == memo:
        post.is_owner = post.user_id == current_user.id
        return post
    record_status(db, post, status_in.status, memo)
    db.commit()
    db.refresh(post)
    post.is_owner = post.user_id == current_user.id
    return post

# 관리자 대시보드 통계 API
@router.get("/admin/stats")
def get_admin_stats(
    db: Session = Depends(get_db), 
    admin: User = Depends(permission_dependency("posts.moderate")) # 🌟 get_current_admin이 알아서 admin@test.com인지 검사해 줍니다.
):

    total_posts = db.query(Post).count()
    total_issues = db.query(Post).filter(Post.post_type == "ISSUE").count()
    
    review_issues = db.query(Post).filter(Post.post_type == "ISSUE", Post.issue_status == "REVIEW").count()
    participating_issues = db.query(Post).filter(Post.post_type == "ISSUE", Post.issue_status == "PARTICIPATING").count()
    resolved_issues = db.query(Post).filter(Post.post_type == "ISSUE", Post.issue_status == "RESOLVED").count()

    recent_issues = db.query(Post).filter(Post.post_type == "ISSUE").order_by(Post.created_at.desc()).limit(5).all()

    return {
        "stats": {
            "total_posts": total_posts,
            "total_issues": total_issues,
            "review": review_issues,
            "participating": participating_issues,
            "resolved": resolved_issues
        },
        "recent_issues": recent_issues
    }

# 내 알림 목록 가져오기
@router.get("/my/notifications")
def get_my_notifications(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # 1. 기준 시간 계산: 현재 시간으로부터 30일 전
    thirty_days_ago = datetime.utcnow() - timedelta(days=30)
    
    # 2. 30일이 지난 오래된 내 알림들을 찾아 DB에서 자동 삭제
    db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.created_at < thirty_days_ago
    ).delete(synchronize_session=False)
    
    db.commit() # 삭제 내역 저장

    # 3. 남은(30일 이내의) 알림만 최신순으로 정렬하여 반환
    return db.query(Notification).filter(Notification.user_id == current_user.id).order_by(Notification.created_at.desc()).all()


# 알림 읽음 처리
@router.patch("/my/notifications/{noti_id}/read")
def read_notification(noti_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    noti = db.query(Notification).filter(Notification.id == noti_id, Notification.user_id == current_user.id).first()
    if noti:
        noti.is_read = True
        db.commit()
    return {"status": "success"}

# 해당 이슈의 처리 이력 목록 가져오기
@router.get("/{post_id}/history")
def get_issue_history(post_id: int, db: Session = Depends(get_db)):
    histories = db.query(IssueHistory).filter(IssueHistory.post_id == post_id).order_by(IssueHistory.created_at.desc()).all()
    
    # 에러 방지를 위해 안전한 딕셔너리 리스트로 변환하여 반환
    return [
        {
            "id": h.id,
            "status": h.status,
            "admin_memo": h.admin_memo,
            "created_at": h.created_at.isoformat() + "Z"
        } for h in histories
    ]

# 1. 게시글 신고하기
@router.post("/{post_id}/report")
def report_post(
    post_id: int,
    report_in: ReportCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    post = db.query(Post).filter(Post.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="게시글을 찾을 수 없습니다.")
    
    # 중복 신고 방지 (같은 유저가 같은 글을 여러 번 신고 차단)
    existing = db.query(Report).filter(Report.post_id == post_id, Report.user_id == current_user.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="이미 신고한 게시글입니다.")

    new_report = Report(
        post_id=post_id,
        user_id=current_user.id,
        reason=report_in.reason
    )
    db.add(new_report)
    db.commit()
    return {"status": "success", "message": "신고가 접수되었습니다."}

# 2. 관리자용: 신고된 목록 조회
@router.get("/admin/reports")
def get_admin_reports(
    db: Session = Depends(get_db), 
    admin: User = Depends(permission_dependency("posts.moderate")) # 🌟 여기도 똑같이 적용
):

    reports = db.query(Report, Post).outerjoin(Post, Post.id == Report.post_id).filter(Report.status == "PENDING").order_by(Report.created_at.desc()).all()
    
    result = []
    for r, post in reports:
        result.append({
            "report_id": r.id,
            "reason": r.reason,
            "created_at": r.created_at.isoformat() + "Z",
            "status": r.status,          # 👈 추가
            "admin_memo": r.admin_memo,
            "post": {
                "id": post.id if post else 0,
                "title": post.title if post else "삭제된 게시글입니다.",
                "content": post.content if post else ""
            } if post else None
        })
    return result

# 👇 [새로 추가] 특정 생활 의견(게시글)과 연결된 참여활동(Volunteer) 불러오기
@router.get("/{post_id}/volunteers")
def get_related_volunteers(post_id: int, db: Session = Depends(get_db)):
    # 현재 게시글의 ID가 issue_id로 등록된 봉사활동을 찾아서 반환
    volunteers = db.query(Volunteer).filter(Volunteer.issue_id == post_id).all()
    return volunteers

# 1. 이슈 팔로우 / 언팔로우 토글 API
@router.post("/{post_id}/follow")
def toggle_follow(post_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # Match the user/post pair; a Post row lock would also block unrelated followers and deletion.
    if db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
            {"key": f"issue-follow:{current_user.id}:{post_id}"})
    post = db.get(Post, post_id)
    if not post:
        raise HTTPException(404, "게시물을 찾을 수 없습니다.")
    ensure_not_blocked(db, current_user.id, post.user_id)
    existing = db.query(IssueFollow).filter(IssueFollow.post_id == post_id, IssueFollow.user_id == current_user.id).first()
    
    if existing:
        db.delete(existing)
        db.commit()
        return {"following": False, "scrap_count": db.query(IssueFollow).filter(IssueFollow.post_id == post_id).count(), "message": "스크랩을 취소했습니다."}
    else:
        new_follow = IssueFollow(post_id=post_id, user_id=current_user.id)
        db.add(new_follow)
        db.commit()
        return {"following": True, "scrap_count": db.query(IssueFollow).filter(IssueFollow.post_id == post_id).count(), "message": "스크랩했습니다."}

# 2. 현재 유저의 팔로우 상태 확인 API
@router.get("/{post_id}/follow/status")
def get_follow_status(post_id: int, db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    user_id = viewer.id if viewer else 0
    scrap_count = db.query(IssueFollow).filter(IssueFollow.post_id == post_id).count()
    if user_id == 0:
        return {"following": False, "scrap_count": scrap_count}
    existing = db.query(IssueFollow).filter(IssueFollow.post_id == post_id, IssueFollow.user_id == user_id).first()
    return {"following": bool(existing), "scrap_count": scrap_count}

# 🌟 [수정] 관리자 신고 처리 (반려 또는 삭제 승인) 및 알림 전송 API
@router.patch("/admin/reports/{report_id}")
def process_report(
    report_id: int,
    action: str, # "REJECT" (반려) 또는 "RESOLVE" (삭제 및 승인)
    admin_memo: str = "",
    db: Session = Depends(get_db),
    admin: User = Depends(permission_dependency("posts.moderate")) # 🌟 핵심: current_user 대신 get_current_admin 사용
):
    # (과거에 있던 if not has_permission(current_user, "posts.moderate"): raise 403 부분 삭제됨)

    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="신고 내역을 찾을 수 없습니다.")

    post = db.query(Post).filter(Post.id == report.post_id).first()
    post_title = post.title if post else "삭제된 게시글"

    if action == "REJECT":
        report.status = "REJECTED"
        report.admin_memo = admin_memo
        report.processed_at = datetime.utcnow()
        
        notif = Notification(
            user_id=report.user_id,
            message=f"🚨 접수하신 신고가 반려되었습니다. (관리자 코멘트: {admin_memo})",
            link=f"/posts/{report.post_id}" if post else "/"
        )
        db.add(notif)
        db.commit()
        return {"message": "신고가 반려 처리되었습니다."}
        
    elif action == "RESOLVE":
        image_url = post.image_url if post else None
        report.status = "RESOLVED"
        report.admin_memo = admin_memo
        report.processed_at = datetime.utcnow()
        
        notif = Notification(
            user_id=report.user_id,
            message=f"🚨 접수하신 신고가 승인되어 게시글이 삭제 조치되었습니다. (처리 내용: {admin_memo})",
            link="/"
        )
        db.add(notif)
        
        if post:
            db.delete(post)
            
        db.commit()
        delete_post_image(image_url)
        return {"message": "게시글이 삭제되고 신고가 승인 처리되었습니다."}

    raise HTTPException(status_code=400, detail="잘못된 처리 요청입니다.")
