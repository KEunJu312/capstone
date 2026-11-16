from app.permissions import permission_dependency, role_of, permissions_of
from datetime import datetime, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import or_
from fastapi.responses import FileResponse
from app.dependencies import get_current_admin
from app.services.withdrawals import WithdrawalInput, refresh_report
from app.services.certification_policy import submission_window
from app.services.participation_rewards import report_reward_fields, volunteer_reward_amount, requires_activity_time
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app import models, schemas
from app.models import User, Post, Comment, Volunteer, VolunteerApplication, VolunteerCertification, IssueFollow
from app.schemas import PostResponse, VolunteerResponse
from app.security import get_current_user, RESIDENCE_VALID_DAYS
from app.models import PointHistory



router = APIRouter(prefix="/users", tags=["Users"])

# 🌟 나중에 관리자 이메일을 바꿀 때는 아래 변수 값만 수정하시면 됩니다!
ADMIN_EMAIL = "admin@test.com"

@router.get("/admin/members")
def get_members(response: Response, db: Session = Depends(get_db), current_user: User = Depends(get_current_admin),
                search: str = Query("", max_length=100), page: int = Query(1, ge=1), limit: int = Query(20, ge=1, le=50)):
    response.headers["Cache-Control"] = "no-store"
    query = db.query(User)
    if term := search.strip():
        query = query.filter(or_(User.nickname.icontains(term, autoescape=True), User.email.icontains(term, autoescape=True),
                                 User.social_email.icontains(term, autoescape=True)))
    total = query.count()
    rows = query.options(joinedload(User.region)).order_by(User.id.desc()).offset((page - 1) * limit).limit(limit).all()
    return {"total": total, "page": page, "items": [member_data(user) for user in rows]}


def member_data(user):
    from app.security import residence_valid
    return {
        "id": user.id, "nickname": user.nickname, "email": user.display_email, "email_from_social": user.email_from_social,
        "profile_image_url": user.profile_image_url, "phone_number": user.phone_number,
        "country": user.country, "region_name": user.region.name if user.region else None,
        "login_provider": user.login_provider, "role": role_of(user), "created_at": user.created_at,
        "total_point": user.total_point, "email_verified": bool(user.email_verified_at) and not user.email_from_social,
        "phone_verified": bool(user.phone_verified_at), "residence_valid": residence_valid(user),
    }


@router.get("/admin/members/{member_id}")
def get_member(member_id: int, response: Response, db: Session = Depends(get_db), current_user: User = Depends(get_current_admin)):
    response.headers["Cache-Control"] = "no-store"
    user = db.query(User).options(joinedload(User.region)).filter(User.id == member_id).first()
    if not user:
        raise HTTPException(404, "회원 정보를 찾을 수 없습니다.")
    return member_data(user)

# 1. 내 정보 조회
@router.get("/me")
def get_my_info(current_user: User = Depends(get_current_user)):
    from app.security import residence_valid
    return {
        "id": current_user.id,
        "email": current_user.display_email,
        "email_from_social": current_user.email_from_social,
        "nickname": current_user.nickname, # 🌟 드디어 닉네임 추가!
        "profile_image_url": current_user.profile_image_url,
        "nickname_updated_at": current_user.nickname_updated_at,
        "phone_number": current_user.phone_number,
        "country": current_user.country,
        "phone_verified_at": current_user.phone_verified_at,
        "email_verified_at": None if current_user.email_from_social else current_user.email_verified_at,
        "login_provider": current_user.login_provider,
        "has_password": bool(current_user.password),
        "region_id": current_user.region_id,
        "region_name": current_user.region.name,
        "residence_verified_at": current_user.residence_verified_at,
        "residence_expires_at": current_user.residence_verified_at + timedelta(days=RESIDENCE_VALID_DAYS) if current_user.residence_verified_at else None,
        "residence_valid": residence_valid(current_user),
        "created_at": current_user.created_at,
        "total_point": current_user.total_point,
        "is_admin": current_user.is_admin,
        "role": role_of(current_user), "permissions": sorted(permissions_of(current_user))
    }

# 2. 내가 쓴 동네 소식 조회
@router.get("/me/posts", response_model=List[PostResponse])
def get_my_posts(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    posts = db.query(Post).filter(Post.user_id == current_user.id).order_by(Post.created_at.desc()).all()
    for post in posts:
        post.is_owner = True
    return posts

# 3. [수정됨] 내가 신청한 활동 및 인증 상태 상세 조회
@router.get("/me/applications")
def get_my_applications_detail(db: Session = Depends(get_db), current_user: User = Depends(get_current_user), page: int = Query(1, ge=1), limit: int = Query(100, ge=1, le=100)):
    rows = (db.query(VolunteerApplication, Volunteer, VolunteerCertification)
        .join(Volunteer, Volunteer.id == VolunteerApplication.volunteer_id)
        .outerjoin(VolunteerCertification, (VolunteerCertification.volunteer_id == Volunteer.id) &
                   (VolunteerCertification.user_id == current_user.id))
        .filter(VolunteerApplication.user_id == current_user.id)
        .order_by(VolunteerApplication.created_at.desc(), VolunteerApplication.id.desc())
        .offset((page - 1) * limit).limit(limit).all())
    result = []
    for app, vol, cert in rows:
        window = submission_window(vol, cert)
        if app.status == "REJECTED":
            window.update(cert_can_submit=False, cert_block_reason="참여가 거절된 활동은 인증할 수 없습니다.")
        result.append({
            "application_id": app.id,
            "volunteer_id": vol.id,
            "title": vol.title,
            "status": app.status,
            "cert_status": cert.status if cert else None,
            "cert_revision": cert.revision if cert else None,
            "cert_updated_at": cert.updated_at if cert else None,
            "cert_id": cert.id if cert else None,
            "cert_image_url": cert.image_url if cert else None,
            "cert_content": cert.content if cert else None,
            "cert_reject_reason": getattr(cert, 'reject_reason', None) if cert else None, # 🌟 추가
            **window,
            **report_reward_fields(vol, cert),
            "start_date": vol.start_date,
            "end_date": vol.end_date,
            "activity_type": vol.activity_type
        })
    return result

# 4. 내 포인트 획득 내역 조회 (맨 아래 추가)
@router.get("/me/points")
def get_my_points(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    histories = db.query(PointHistory).filter(PointHistory.user_id == current_user.id).order_by(PointHistory.created_at.desc()).all()
    return [{"id": h.id, "amount": h.amount, "description": h.description, "created_at": h.created_at} for h in histories]

# 5. 관리자 전용: 전체 대기 중인 인증 내역 조회
@router.get("/admin/certifications")
def get_pending_certifications(db: Session = Depends(get_db), current_user: User = Depends(permission_dependency("activities.manage")),
                               page: int = Query(1, ge=1), limit: int = Query(100, ge=1, le=100)):
    
    # 🌟 2. 핵심 로직: 상태가 "PENDING"이거나, 상태값이 누락된(None) 보고서까지 모두 가져오도록 |(OR) 조건 추가
    certs = db.query(VolunteerCertification).options(joinedload(VolunteerCertification.volunteer), joinedload(VolunteerCertification.user)).filter(
        (VolunteerCertification.status == "PENDING") | (VolunteerCertification.status == None)
    ).order_by(VolunteerCertification.updated_at.desc().nullslast(), VolunteerCertification.created_at.desc(), VolunteerCertification.id.desc()).offset((page - 1) * limit).limit(limit).all()
    
    result = []
    for c in certs:
        vol, user = c.volunteer, c.user
        
        result.append({
            "cert_id": c.id, "revision": c.revision, "updated_at": c.updated_at,
            "user_id": c.user_id, "can_view_member": current_user.is_admin,
            "volunteer_id": vol.id if vol else 0, 
            "volunteer_title": vol.title if vol else "삭제된 활동입니다.",
            "user_email": user.display_email if user else None,
            "user_nickname": user.nickname if user and user.nickname else "동네 이웃",
            "content": c.content, 
            "image_url": c.image_url, 
            "created_at": c.created_at.isoformat() + "Z" if c.created_at else "",
            
            # 🌟 [추가] 인증글 작성자(c.user_id)가 봉사 주최자(vol.user_id)와 같으면 True(보고서) 반환
            "is_report": (vol.user_id == c.user_id) if vol else False,
            **report_reward_fields(vol, c),
            "expected_reward": volunteer_reward_amount(vol, c) if not requires_activity_time(vol) or c.activity_started_at else 0,
            "reward_budget": vol.reward_budget, "reward_spent": vol.reward_spent,
        })
    return result

# 6. [새로 추가됨] 내가 쓴 댓글 조회
@router.get("/me/comments")
def get_my_comments(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # Comment 모델이 존재하는 경우, 조인해서 글 제목까지 가져오기
    try:
        comments_with_posts = db.query(Comment, Post.title).join(Post, Comment.post_id == Post.id)\
                                .filter(Comment.user_id == current_user.id, Comment.deleted.is_(False))\
                                .order_by(Comment.created_at.desc()).all()
        result = []
        for comment, post_title in comments_with_posts:
            result.append({
                "id": comment.id,
                "post_id": comment.post_id,
                "post_title": post_title,
                "content": comment.content,
                "created_at": comment.created_at
            })
        return result
    except Exception as e:
        print(f"댓글 조회 에러 (팀원의 Comment 모델을 확인해주세요): {e}")
        return []

# 🌟 [수정] 내가 주최한(모집 중인) 봉사활동 목록 불러오기 (인증 내역 포함)
@router.get("/me/hosted-volunteers")
def get_my_hosted_volunteers(
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    # 내가 작성한 봉사활동만 최신순으로 가져오기
    vols = db.query(Volunteer).filter(Volunteer.user_id == current_user.id).order_by(Volunteer.created_at.desc()).all()
    
    result = []
    for vol in vols:
        # 주최자가 제출한 인증(결과 보고서) 내역이 있는지 확인
        cert = db.query(VolunteerCertification).filter(
            VolunteerCertification.volunteer_id == vol.id, 
            VolunteerCertification.user_id == current_user.id
        ).first()
        
        result.append({
            "id": vol.id,
            "title": vol.title,
            "location": vol.location,
            "capacity": vol.capacity,
            "activity_type": vol.activity_type,
            "status": vol.status,
            "end_date": vol.end_date,
            "created_at": vol.created_at,
            "app_count": db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == vol.id).count(),
            "cert_id": cert.id if cert else None,
            "cert_status": cert.status if cert else None,
            "cert_revision": cert.revision if cert else None,
            "cert_updated_at": cert.updated_at if cert else None,
            "cert_image_url": cert.image_url if cert else None,
            "cert_content": cert.content if cert else None,
            "cert_reject_reason": getattr(cert, 'reject_reason', None) if cert else None, # 🌟 추가
            **submission_window(vol, cert),
            **report_reward_fields(vol, cert),
        })
    return result

# 🌟 기존 "/me/follows" 를 "/me/followed-issues" 로 변경합니다.
@router.get("/me/followed-issues", response_model=List[PostResponse])
def get_my_followed_issues(
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    # 1. 내가 팔로우한 기록(IssueFollow)을 최신순으로 모두 가져옵니다.
    follows = db.query(IssueFollow).filter(IssueFollow.user_id == current_user.id).order_by(IssueFollow.created_at.desc()).all()
    
    result = []
    # 2. 팔로우 기록에 해당하는 원본 게시글(Post)을 찾아 리스트에 담습니다.
    for f in follows:
        post = db.query(Post).filter(Post.id == f.post_id).first()
        if post:
            post.is_owner = post.user_id == current_user.id
            result.append(post)
            
    return result

# 닉네임 변경 API (30일 제한)
@router.patch("/me/nickname")
def update_my_nickname(
    payload: schemas.NicknameUpdateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    new_nickname = payload.nickname.strip()
    if not new_nickname:
        raise HTTPException(status_code=400, detail="닉네임을 입력해 주세요.")

    if new_nickname == current_user.nickname:
        raise HTTPException(status_code=400, detail="현재 사용 중인 닉네임과 동일합니다.")

    # 닉네임 중복 검사 (선택 사항이지만 커뮤니티 특성상 권장)
    existing = db.query(models.User).filter(
        models.User.nickname == new_nickname,
        models.User.id != current_user.id
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="이미 사용 중인 닉네임입니다.")

    # 🌟 30일 경과 여부 체크 (created_at 등과 동일하게 UTC 기준 비교)
    now = datetime.utcnow()
    if current_user.nickname_updated_at:
        next_available_date = current_user.nickname_updated_at + timedelta(days=30)
        if now < next_available_date:
            remaining = next_available_date - now
            # 남은 일수 올림 처리 (예: 29일 12시간 남았으면 30일로 안내)
            remaining_days = remaining.days + (1 if remaining.seconds > 0 else 0)
            raise HTTPException(
                status_code=400,
                detail=f"닉네임은 30일마다 변경할 수 있습니다. (다음 변경까지 {remaining_days}일 남음)"
            )

    # 닉네임 및 변경 시각 업데이트
    current_user.nickname = new_nickname
    current_user.nickname_updated_at = now
    db.commit()
    db.refresh(current_user)

    return {
        "message": "닉네임이 성공적으로 변경되었습니다.",
        "nickname": current_user.nickname,
        "nickname_updated_at": current_user.nickname_updated_at
    }


# 회원 탈퇴 API
@router.delete("/me")
def withdraw_my_account(
    payload: WithdrawalInput,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    from app.services.accounts import delete_account
    delete_account(db, current_user.id, payload.reason, payload.detail)
    # The DB ledger survives a report write failure; admin download regenerates it.
    try:
        refresh_report(db)
    except Exception:
        db.rollback()
        import logging
        logging.getLogger(__name__).error("withdrawal_report_refresh_failed")
    return {"message": "회원 탈퇴가 완료되었습니다. 그동안 이용해 주셔서 감사합니다."}


@router.get("/admin/withdrawals/export")
def export_withdrawals(db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    try:
        path = refresh_report(db)
    except Exception:
        db.rollback()
        raise HTTPException(503, "탈퇴 기록 파일을 생성하지 못했습니다. 다시 시도해주세요.") from None
    return FileResponse(path, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        filename="withdrawals.xlsx", headers={"Cache-Control": "no-store"})
