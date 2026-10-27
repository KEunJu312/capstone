from datetime import datetime, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app import models, schemas
from app.models import User, Post, Comment, Volunteer, VolunteerApplication, VolunteerCertification, IssueFollow
from app.schemas import PostResponse, VolunteerResponse
from app.security import get_current_user
from app.models import PointHistory



router = APIRouter(prefix="/users", tags=["Users"])

# 🌟 나중에 관리자 이메일을 바꿀 때는 아래 변수 값만 수정하시면 됩니다!
ADMIN_EMAIL = "admin@test.com"

# 1. 내 정보 조회
@router.get("/me")
def get_my_info(current_user: User = Depends(get_current_user)):
    from app.security import residence_valid
    return {
        "id": current_user.id,
        "email": current_user.email,
        "nickname": current_user.nickname, # 🌟 드디어 닉네임 추가!
        "profile_image_url": current_user.profile_image_url,
        "nickname_updated_at": current_user.nickname_updated_at,
        "phone_number": current_user.phone_number,
        "country": current_user.country,
        "phone_verified_at": current_user.phone_verified_at,
        "email_verified_at": current_user.email_verified_at,
        "login_provider": current_user.login_provider,
        "has_password": bool(current_user.password),
        "region_id": current_user.region_id,
        "region_name": current_user.region.name,
        "residence_verified_at": current_user.residence_verified_at,
        "residence_expires_at": current_user.residence_verified_at + timedelta(days=30) if current_user.residence_verified_at else None,
        "residence_valid": residence_valid(current_user),
        "created_at": current_user.created_at,
        "total_point": current_user.total_point,
        "is_admin": current_user.is_admin
    }

# 2. 내가 쓴 동네 소식 조회
@router.get("/me/posts", response_model=List[PostResponse])
def get_my_posts(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return db.query(Post).filter(Post.user_id == current_user.id).order_by(Post.created_at.desc()).all()

# 3. [수정됨] 내가 신청한 활동 및 인증 상태 상세 조회
@router.get("/me/applications")
def get_my_applications_detail(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    apps = db.query(VolunteerApplication).filter(VolunteerApplication.user_id == current_user.id).order_by(VolunteerApplication.created_at.desc()).all()
    result = []
    for app in apps:
        vol = db.query(Volunteer).filter(Volunteer.id == app.volunteer_id).first()
        cert = db.query(VolunteerCertification).filter(VolunteerCertification.volunteer_id == vol.id, VolunteerCertification.user_id == current_user.id).first()
        result.append({
            "application_id": app.id,
            "volunteer_id": vol.id,
            "title": vol.title,
            "status": app.status,
            "cert_status": cert.status if cert else None,
            "cert_id": cert.id if cert else None,
            "cert_image_url": cert.image_url if cert else None,
            "cert_content": cert.content if cert else None,
            "cert_reject_reason": getattr(cert, 'reject_reason', None) if cert else None, # 🌟 추가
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
def get_pending_certifications(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # 🌟 1. 하드코딩 완전 제거: DB의 is_admin 권한만 깔끔하게 검사
    if not current_user.is_admin:
        return []
    
    # 🌟 2. 핵심 로직: 상태가 "PENDING"이거나, 상태값이 누락된(None) 보고서까지 모두 가져오도록 |(OR) 조건 추가
    certs = db.query(VolunteerCertification).filter(
        (VolunteerCertification.status == "PENDING") | (VolunteerCertification.status == None)
    ).order_by(VolunteerCertification.created_at.desc()).all()
    
    result = []
    for c in certs:
        vol = db.query(Volunteer).filter(Volunteer.id == c.volunteer_id).first()
        user = db.query(User).filter(User.id == c.user_id).first()
        
        result.append({
            "cert_id": c.id, 
            "volunteer_id": vol.id if vol else 0, 
            "volunteer_title": vol.title if vol else "삭제된 활동입니다.",
            "user_email": user.email if user and user.email else "동네 이웃", 
            "content": c.content, 
            "image_url": c.image_url, 
            "created_at": c.created_at.isoformat() + "Z" if c.created_at else "",
            
            # 🌟 [추가] 인증글 작성자(c.user_id)가 봉사 주최자(vol.user_id)와 같으면 True(보고서) 반환
            "is_report": (vol.user_id == c.user_id) if vol else False
        })
    return result

# 6. [새로 추가됨] 내가 쓴 댓글 조회
@router.get("/me/comments")
def get_my_comments(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # Comment 모델이 존재하는 경우, 조인해서 글 제목까지 가져오기
    try:
        comments_with_posts = db.query(Comment, Post.title).join(Post, Comment.post_id == Post.id)\
                                .filter(Comment.user_id == current_user.id)\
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
            # 👇 아래 4줄이 핵심 추가 데이터입니다
            "cert_status": cert.status if cert else None,
            "cert_image_url": cert.image_url if cert else None,
            "cert_content": cert.content if cert else None,
            "cert_status": cert.status if cert else None,
            "cert_image_url": cert.image_url if cert else None,
            "cert_content": cert.content if cert else None,
            "cert_reject_reason": getattr(cert, 'reject_reason', None) if cert else None, # 🌟 추가
        })
    return result

# 🌟 기존 "/me/follows" 를 "/me/followed-issues" 로 변경합니다.
@router.get("/me/followed-issues")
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
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    from app.uploads import delete_post_image, delete_profile_image
    profile_image = current_user.profile_image_url
    post_images = [url for (url,) in db.query(Post.image_url).filter(Post.user_id == current_user.id, Post.image_url.isnot(None)).all()]
    user_id = current_user.id

    # 🌟 CASCADE가 설정되지 않은 연관 테이블 데이터 정리 (외래키 에러 방지)
    # 1) 관리자로서 심사했던 기록이 있다면 reviewed_by를 NULL 처리
    db.query(models.MissionVerification).filter(
        models.MissionVerification.reviewed_by == user_id
    ).update({"reviewed_by": None}, synchronize_session=False)

    # 2) 미션 인증, 상점 쿠폰 구매 내역, 알림, 신고, 이슈 팔로우 삭제
    db.query(models.MissionVerification).filter(models.MissionVerification.user_id == user_id).delete(synchronize_session=False)
    db.query(models.Purchase).filter(models.Purchase.user_id == user_id).delete(synchronize_session=False)
    db.query(models.Notification).filter(models.Notification.user_id == user_id).delete(synchronize_session=False)
    db.query(models.Report).filter(models.Report.user_id == user_id).delete(synchronize_session=False)
    db.query(models.IssueFollow).filter(models.IssueFollow.user_id == user_id).delete(synchronize_session=False)

    # 3) 마스코트 포인트 로그(PointLog)는 마을 전체 에너지를 유지하기 위해 user_id만 NULL로 연결 해제
    db.query(models.PointLog).filter(models.PointLog.user_id == user_id).update(
        {"user_id": None}, synchronize_session=False
    )

    # 4) 유저 본체 삭제 (Post, Comment, PostLike, Volunteer, PointHistory 등은 CASCADE로 자동 삭제됨)
    db.delete(current_user)
    db.commit()
    for url in post_images:
        delete_post_image(url)
    delete_profile_image(profile_image)

    return {"message": "회원 탈퇴가 완료되었습니다. 그동안 이용해 주셔서 감사합니다."}
