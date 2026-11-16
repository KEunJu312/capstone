from app.permissions import has_permission, permission_dependency
from app.security import require_community_access
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy import func, and_, or_
from sqlalchemy.orm import Session, joinedload
from typing import Annotated, List, Optional, Literal
from app.uploads import read_report, commit_submission

from fastapi import File, UploadFile, Form # 👈 파일 상단에 import 추가
import uuid

import math
from app.database import get_db
from app.models import Volunteer, VolunteerApplication, User, VolunteerCertification, PointHistory, Region, Post
from app.schemas import VolunteerCreate, VolunteerResponse, VolunteerDetailResponse, VolunteerApplicationResponse, VolunteerUpdate, VolunteerCertificationCreate, VolunteerCertificationResponse, VolunteerListResponse
from app.security import get_current_user, get_optional_user, visible_authors, ensure_not_blocked
from app.dependencies import get_current_admin
from app.models import PointHistory, PointLog
from app.models import Notification
from app.services.participation_rewards import (volunteer_reward_amount, approve_reward_plan,
    validate_activity_time, budget_summary)
from app.schemas import ActivityRewardApproval
from app.services.certification_policy import REPORT_WINDOW, require_submission_window, utc_now

router = APIRouter(prefix="/volunteers", tags=["Volunteers"])
from app.models import VolunteerComment
from app.schemas import CommentCreate
from app.services.comments import comment_page, comment_data, reply_parent, remove_comment


@router.get("/{volunteer_id}/comment-page")
def activity_comments(volunteer_id: int, page: int = Query(1, ge=1, le=100000), focus_id: int | None = Query(None, ge=1), db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    if not db.get(Volunteer, volunteer_id):
        raise HTTPException(404, "활동을 찾을 수 없습니다.")
    return comment_page(db, VolunteerComment, VolunteerComment.volunteer_id, volunteer_id, viewer, page, focus_id)


@router.post("/{volunteer_id}/comments")
def add_activity_comment(volunteer_id: int, data: CommentCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_community_access(user)
    activity = db.query(Volunteer).filter_by(id=volunteer_id).with_for_update(read=True, key_share=True).first()
    if not activity:
        raise HTTPException(404, "활동을 찾을 수 없습니다.")
    ensure_not_blocked(db, user.id, activity.user_id)
    if data.is_anonymous:
        raise HTTPException(422, "활동 댓글은 닉네임으로 작성합니다.")
    parent = reply_parent(db, VolunteerComment, VolunteerComment.volunteer_id, volunteer_id, data.parent_id, user)
    comment = VolunteerComment(volunteer_id=volunteer_id, user_id=user.id, content=data.content, parent_id=data.parent_id)
    db.add(comment); db.commit(); db.refresh(comment)
    return comment_data(comment, user, parent)


@router.delete("/{volunteer_id}/comments/{comment_id}", status_code=204)
def delete_activity_comment(volunteer_id: int, comment_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    comment = db.query(VolunteerComment).filter_by(id=comment_id, volunteer_id=volunteer_id).with_for_update().first()
    if not comment:
        raise HTTPException(404, "댓글을 찾을 수 없습니다.")
    if comment.user_id != user.id and not has_permission(user, "activities.manage"):
        raise HTTPException(403, "삭제 권한이 없습니다.")
    remove_comment(db, VolunteerComment, comment)
    db.commit()

# 공식 활동 승격을 위한 요청 스키마
class PromoteRequest(ActivityRewardApproval):
    pass

# 1. 참여/봉사 목록 조회 (🌟 issue_id 누락 복구)
@router.get("", response_model=VolunteerListResponse)
@router.get("/", response_model=VolunteerListResponse)
def get_volunteers(
    region_id: Optional[int] = None,
    activity_type: Optional[str] = None,
    search: Optional[str] = None,
    district: Optional[Literal["기흥구", "수지구", "처인구"]] = None,
    city: Optional[Literal["용인시"]] = None,
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    viewer: Optional[User] = Depends(get_optional_user),
):
    query = visible_authors(db.query(Volunteer), Volunteer, viewer, db)
    if region_id: query = query.filter(Volunteer.region_id == region_id)
    if city:
        from sqlalchemy import or_
        query = query.filter(Volunteer.region.has(or_(Region.name.contains("용인시"),
            Region.name.startswith("기흥구"), Region.name.startswith("수지구"), Region.name.startswith("처인구"))))
    if district:
        query = query.filter(Volunteer.region.has(Region.name.contains(district)))
    if activity_type: query = query.filter(Volunteer.activity_type == activity_type)
    if search: query = query.filter(Volunteer.title.ilike(f"%{search}%"))

    total_count = query.count()
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 1
    volunteers = query.order_by(Volunteer.created_at.desc()).offset((page - 1) * limit).limit(limit).all()

    counts = dict(db.query(VolunteerApplication.volunteer_id, func.count(VolunteerApplication.id))
        .filter(VolunteerApplication.volunteer_id.in_([v.id for v in volunteers]))
        .group_by(VolunteerApplication.volunteer_id).all()) if volunteers else {}
    result = []
    for vol in volunteers:
        count = counts.get(vol.id, 0)
        vol_dict = {
            "id": vol.id, "title": vol.title, "content": vol.content, "location": vol.location,
            "capacity": vol.capacity, "activity_type": vol.activity_type, "reward_point": vol.reward_point,
            "reward_policy": vol.reward_policy, "expected_minutes": vol.expected_minutes,
            "status": vol.status, "start_date": vol.start_date, "end_date": vol.end_date,
            "user_id": vol.user_id, "region_id": vol.region_id, "created_at": vol.created_at,
            "app_count": count,
            "service_category": vol.service_category, "location_address": vol.location_address,
            "latitude": vol.latitude, "longitude": vol.longitude,
            "issue_id": vol.issue_id # 🌟 핵심: 프론트엔드가 생활 의견과 연동할 수 있도록 값을 내려줍니다!
        }
        result.append(vol_dict)

    return {"total_count": total_count, "total_pages": total_pages, "current_page": page, "items": result}

# 2. 활동 등록 (🌟 id==1 제거)
@router.post("", response_model=VolunteerResponse)
@router.post("/", response_model=VolunteerResponse)
def create_volunteer(
    vol_in: VolunteerCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 🌟 하드코딩 제거: DB의 진짜 is_admin 값을 확인
    require_community_access(current_user)
    if vol_in.issue_id is not None:
        issue = db.query(Post).filter(Post.id == vol_in.issue_id).with_for_update(read=True).first()
        if not issue or issue.post_type != "ISSUE":
            raise HTTPException(422, "연결할 생활 의견을 찾을 수 없습니다.")
        ensure_not_blocked(db, current_user.id, issue.user_id)
    if not has_permission(current_user, "activities.manage"):
        vol_in.activity_type = "COMMUNITY"
        vol_in.reward_point = 0

    new_vol = Volunteer(
        title=vol_in.title, content=vol_in.content, location=vol_in.location, capacity=vol_in.capacity,
        service_category=vol_in.service_category, location_address=vol_in.location_address,
        latitude=vol_in.latitude, longitude=vol_in.longitude,
        activity_type="COMMUNITY", reward_point=0, reward_policy="TIME_V1",
        expected_minutes=vol_in.expected_minutes, start_date=vol_in.start_date,
        end_date=vol_in.end_date, user_id=current_user.id, region_id=current_user.region_id, issue_id=vol_in.issue_id
    )
    if vol_in.expected_minutes > (vol_in.end_date - vol_in.start_date).total_seconds() // 60:
        raise HTTPException(422, "예상 활동 시간은 활동 기간을 넘을 수 없습니다.")
    if vol_in.activity_type == "OFFICIAL":
        if not vol_in.reward_approval:
            raise HTTPException(422, "포인트 지급에는 공익성·안전·예산 사전 확인이 필요합니다.")
        approve_reward_plan(new_vol, vol_in.reward_approval, current_user.id)
    db.add(new_vol)
    db.commit()
    db.refresh(new_vol)
    return new_vol

# 3. [관리자 전용] 주민 활동을 공식 활동으로 승격 (Promote)
@router.patch("/{volunteer_id}/promote", response_model=VolunteerResponse)
def promote_volunteer(
    volunteer_id: int,
    req: PromoteRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(permission_dependency("activities.manage"))
):

    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).populate_existing().with_for_update().first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    if vol.activity_type == "OFFICIAL":
        raise HTTPException(status_code=400, detail="이미 포인트 지급 활동입니다.")

    approve_reward_plan(vol, req, admin.id)
    db.commit()
    db.refresh(vol)
    return vol

# 4. 봉사활동 참여 신청하기
@router.post("/{volunteer_id}/apply", response_model=VolunteerApplicationResponse)
def apply_volunteer(
    volunteer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_community_access(current_user)
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).populate_existing().with_for_update().first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    ensure_not_blocked(db, current_user.id, vol.user_id)
    if vol.user_id == current_user.id:
        raise HTTPException(400, "본인이 등록한 활동은 신청할 수 없습니다.")
    now = datetime.utcnow() # 👈 현재 시간 확인

    if now < vol.start_date:
        raise HTTPException(status_code=400, detail="아직 모집 기간이 시작되지 않았습니다.")
    if now > vol.end_date or vol.status == "COMPLETED":
        raise HTTPException(status_code=400, detail="이미 종료된 활동입니다.")

    # 👇 추가된 방어 로직: 모집 인원 초과 확인
    current_apps_count = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == volunteer_id).count()
    if current_apps_count >= vol.capacity:
        raise HTTPException(status_code=400, detail="정원이 마감되어 신청할 수 없습니다.")

    existing = db.query(VolunteerApplication).filter(
        VolunteerApplication.volunteer_id == volunteer_id,
        VolunteerApplication.user_id == current_user.id
    ).first()

    if existing:
        raise HTTPException(status_code=400, detail="이미 신청하셨습니다.")

    new_app = VolunteerApplication(volunteer_id=volunteer_id, user_id=current_user.id)
    db.add(new_app)
    db.commit()
    db.refresh(new_app)
    return new_app

# 4-2. 봉사활동 신청 취소
@router.delete("/{volunteer_id}/apply")
def cancel_volunteer_application(volunteer_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).populate_existing().with_for_update().first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    now = datetime.utcnow()
    if now >= vol.end_date:
        raise HTTPException(status_code=400, detail="이미 시작된 활동은 취소할 수 없습니다.")

    app = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == volunteer_id, VolunteerApplication.user_id == current_user.id).first()
    if not app: raise HTTPException(status_code=400, detail="신청 내역이 없습니다.")

    cert = db.query(VolunteerCertification).filter(VolunteerCertification.volunteer_id == volunteer_id, VolunteerCertification.user_id == current_user.id).populate_existing().with_for_update().first()
    if cert and (cert.status == "APPROVED" or cert.reward_processed):
        raise HTTPException(400, "승인된 활동은 신청을 취소할 수 없습니다.")
    old_image = cert.image_url if cert else None
    if cert: db.delete(cert)

    db.delete(app)
    db.commit()
    from app.uploads import delete_certification_image
    delete_certification_image(old_image)
    return {"message": "신청이 취소되었습니다."}

# --- [상세 페이지용 API 추가] ---

# 5. 특정 참여/봉사 활동 상세 조회
@router.get("/{volunteer_id}", response_model=VolunteerDetailResponse)
def get_volunteer(volunteer_id: int, db: Session = Depends(get_db)):
    vol = db.query(Volunteer).options(joinedload(Volunteer.author)).filter(Volunteer.id == volunteer_id).first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    vol.author_nickname = vol.author.nickname if vol.author and vol.author.nickname else "동네 이웃"
    vol.author_profile_image_url = vol.author.profile_image_url if vol.author else None
    if vol.reward_policy == "TIME_V1" and vol.activity_type == "OFFICIAL":
        open_review = db.query(VolunteerCertification.id).filter(VolunteerCertification.volunteer_id == vol.id,
            or_(VolunteerCertification.status == "PENDING", and_(VolunteerCertification.status == "REJECTED",
                VolunteerCertification.resubmission_deadline > utc_now()))).first() is not None
        vol.reward_budget_summary = budget_summary(vol, open_review)
    return vol

# 6. 현재 신청 현황 및 내 신청 여부 조회
@router.get("/{volunteer_id}/status")
def get_volunteer_status(volunteer_id: int, db: Session = Depends(get_db), viewer: Optional[User] = Depends(get_optional_user)):
    user_id = viewer.id if viewer else 0
    # 현재 신청자 수 계산
    app_count = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == volunteer_id).count()

    # 내 신청 여부 확인
    is_applied = False
    if user_id > 0:
        existing = db.query(VolunteerApplication).filter(
            VolunteerApplication.volunteer_id == volunteer_id,
            VolunteerApplication.user_id == user_id
        ).first()
        is_applied = existing is not None

    return {"app_count": app_count, "is_applied": is_applied}

# 7. 활동 삭제 (🌟 id==1 제거)
@router.delete("/{volunteer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_volunteer(volunteer_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).populate_existing().with_for_update().first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    if vol.user_id != current_user.id and not has_permission(current_user, "activities.manage"): # 🌟 수정됨
        raise HTTPException(status_code=403, detail="삭제 권한이 없습니다.")
    images = [url for (url,) in db.query(VolunteerCertification.image_url).filter_by(volunteer_id=volunteer_id).all()]
    db.delete(vol)
    db.commit()
    from app.uploads import delete_certification_image
    for url in images:
        delete_certification_image(url)
    return None

# 7-2. 활동 수정 (🌟 id==1 제거)
@router.patch("/{volunteer_id}", response_model=VolunteerResponse)
def update_volunteer(volunteer_id: int, vol_in: VolunteerUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_community_access(current_user)
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).populate_existing().with_for_update().first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    if vol.user_id != current_user.id and not has_permission(current_user, "activities.manage"): # 🌟 수정됨
        raise HTTPException(status_code=403, detail="수정 권한이 없습니다.")

    start = vol_in.start_date if vol_in.start_date is not None else vol.start_date
    end = vol_in.end_date if vol_in.end_date is not None else vol.end_date
    if start >= end:
        raise HTTPException(422, '종료일은 시작일 이후여야 합니다.')

    if vol.reward_policy == "TIME_V1" and vol.activity_type == "OFFICIAL":
        frozen = {"start_date", "end_date", "capacity", "expected_minutes", "location", "service_category", "location_address", "latitude", "longitude"}
        if any(getattr(vol_in, name) != getattr(vol, name) for name in frozen.intersection(vol_in.model_fields_set)):
            raise HTTPException(409, "포인트 지급 승인 후에는 일정·정원·장소·활동 시간과 유형을 변경할 수 없습니다.")
    expected = vol_in.expected_minutes if vol_in.expected_minutes is not None else vol.expected_minutes
    if expected and expected > (end - start).total_seconds() // 60:
        raise HTTPException(422, "예상 활동 시간은 활동 기간을 넘을 수 없습니다.")

    if (start != vol.start_date or end != vol.end_date) and (
        vol.end_date <= utc_now() or db.query(VolunteerCertification.id).filter_by(volunteer_id=vol.id).first()
    ):
        raise HTTPException(409, "활동이 종료되었거나 보고서가 제출된 뒤에는 일정을 변경할 수 없습니다.")

    if vol_in.capacity is not None:
        applicants = db.query(VolunteerApplication).filter_by(volunteer_id=volunteer_id).count()
        if vol_in.capacity < applicants:
            raise HTTPException(400, "모집 정원은 현재 신청 인원보다 작게 설정할 수 없습니다.")

    if vol_in.title is not None: vol.title = vol_in.title
    if vol_in.content is not None: vol.content = vol_in.content
    if vol_in.location is not None: vol.location = vol_in.location
    if vol_in.capacity is not None: vol.capacity = vol_in.capacity
    if vol_in.start_date is not None: vol.start_date = vol_in.start_date
    if vol_in.end_date is not None: vol.end_date = vol_in.end_date
    if vol_in.expected_minutes is not None: vol.expected_minutes = vol_in.expected_minutes
    if vol_in.service_category is not None: vol.service_category = vol_in.service_category
    place_fields = {"location_address", "latitude", "longitude"}
    if vol_in.location is not None and not place_fields.intersection(vol_in.model_fields_set):
        vol.location_address = vol.latitude = vol.longitude = None
    for name in place_fields.intersection(vol_in.model_fields_set):
        setattr(vol, name, getattr(vol_in, name))
    if (vol.latitude is None) != (vol.longitude is None):
        raise HTTPException(422, "위도와 경도를 함께 지정해 주세요.")
    db.commit()
    db.refresh(vol)
    return vol



# 8. 활동 마감 (일괄 포인트 지급 제거 -> 상태만 마감으로 변경)
@router.post("/{volunteer_id}/complete")
def complete_volunteer_and_give_points(volunteer_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    require_community_access(current_user)
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).populate_existing().with_for_update().first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    if not has_permission(current_user, "activities.manage") and vol.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="활동 마감 권한이 없습니다.")
    if vol.status == "COMPLETED":
        raise HTTPException(status_code=400, detail="이미 마감된 활동입니다.")

    if vol.activity_type == "OFFICIAL" and not has_permission(current_user, "activities.manage"):
        raise HTTPException(status_code=403, detail="포인트 지급 활동의 마감은 관리자만 가능합니다.")

    # 🌟 활동 상태를 '마감(COMPLETED)'으로만 변경합니다.
    vol.status = "COMPLETED"

    # 🌟 [핵심 변경 사항] 기존에 있던 '신청자 전원에게 포인트를 무조건 일괄 지급하는 로직'을 완전히 삭제했습니다.
    # 이제 참여자는 반드시 개별 인증 사진을 올려야 하며, 관리자가 이를 직접 승인(approve)해야만 포인트가 지급됩니다.

    db.commit()
    return {"message": "활동이 성공적으로 마감되었습니다. (참여 포인트는 개별 인증 승인 시 지급됩니다)"}


# 9. 활동 종료 후 주최자/참여자 보고서 제출
@router.post("/{volunteer_id}/certifications")
def create_certification_with_file(
    volunteer_id: int, content: str = Form(""), file: UploadFile = File(None),
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
    activity_started_at: datetime | None = Form(None), activity_ended_at: datetime | None = Form(None),
    break_minutes: int = Form(0, ge=0, le=1440),
):
    return save_certification(volunteer_id, content, file, None, db, current_user, activity_started_at, activity_ended_at, break_minutes)


@router.put("/{volunteer_id}/certifications")
def update_certification(
    volunteer_id: int, revision: int = Form(..., ge=1), content: str = Form(""), file: UploadFile = File(None),
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user),
    activity_started_at: datetime | None = Form(None), activity_ended_at: datetime | None = Form(None),
    break_minutes: int = Form(0, ge=0, le=1440),
):
    return save_certification(volunteer_id, content, file, revision, db, current_user, activity_started_at, activity_ended_at, break_minutes)


def save_certification(volunteer_id, content, file, revision, db, current_user, activity_started_at=None, activity_ended_at=None, break_minutes=0):
    require_community_access(current_user)
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).populate_existing().with_for_update().first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    # 주최자이거나 신청자인지 확인
    is_host = (vol.user_id == current_user.id)
    is_applicant = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == volunteer_id, VolunteerApplication.user_id == current_user.id, VolunteerApplication.status != "REJECTED").first()

    if not is_host and not is_applicant:
        raise HTTPException(status_code=400, detail="해당 활동의 참여자 또는 주최자만 인증할 수 있습니다.")

    existing = db.query(VolunteerCertification).filter(VolunteerCertification.volunteer_id == volunteer_id, VolunteerCertification.user_id == current_user.id).populate_existing().with_for_update().first()
    old_image = existing.image_url if existing else None
    if revision is not None and not existing:
        raise HTTPException(404, "수정할 인증 내역이 없습니다.")
    if existing:
        if existing.status == "APPROVED" or existing.reward_processed:
            raise HTTPException(409, "승인된 보고서는 수정하거나 다시 제출할 수 없습니다.")
        if revision is None:
            raise HTTPException(400, "이미 인증글을 작성하셨습니다. 수정 기능을 이용해 주세요.")
        if revision is not None and revision != existing.revision:
            raise HTTPException(409, "보고서가 변경되었습니다. 새로 불러온 뒤 수정해 주세요.")
    require_submission_window(vol, existing)
    if vol.reward_policy == "TIME_V1" and vol.activity_type == "OFFICIAL":
        activity_started_at, activity_ended_at = validate_activity_time(vol, activity_started_at, activity_ended_at, break_minutes)
    content = content.strip()
    if len(content) > 5000:
        raise HTTPException(400, "보고 내용은 5,000자 이하로 작성해 주세요.")
    if not content and not file and not old_image:
        raise HTTPException(400, "보고 내용을 작성하거나 파일을 첨부해 주세요.")

    image_url = old_image
    file_location = None
    if file:
        from pathlib import Path
        file_bytes, extension = read_report(file)
        directory = Path("uploads/reports" if extension in ("pdf", "docx", "hwp", "hwpx") else "uploads")
        directory.mkdir(parents=True, exist_ok=True)
        file_location = directory / f"{uuid.uuid4()}.{extension}"
        try:
            file_location.write_bytes(file_bytes)
        except OSError:
            file_location.unlink(missing_ok=True)
            raise
        file_location = file_location.as_posix()
        image_url = f"/{file_location}"

    cert = existing or VolunteerCertification(volunteer_id=volunteer_id, user_id=current_user.id)
    if existing:
        cert.revision += 1
        cert.updated_at = utc_now()
    cert.content, cert.image_url, cert.status, cert.reject_reason = content, image_url, "PENDING", None
    if vol.reward_policy == "TIME_V1" and vol.activity_type == "OFFICIAL":
        cert.activity_started_at, cert.activity_ended_at, cert.break_minutes = activity_started_at, activity_ended_at, break_minutes
    db.add(cert)
    commit_submission(db, file_location, old_image if file else None)
    return {"message": "보고서를 제출했습니다.", "revision": cert.revision}


def lock_certification(cert_id, db):
    identity = db.query(VolunteerCertification.volunteer_id).filter_by(id=cert_id).first()
    if not identity:
        raise HTTPException(404, "인증 내역이 없습니다.")
    # All submission/review paths lock activity -> report -> recipient in that order.
    vol = db.query(Volunteer).filter_by(id=identity.volunteer_id).populate_existing().with_for_update().first()
    cert = db.query(VolunteerCertification).filter_by(id=cert_id).populate_existing().with_for_update().first()
    if not vol or not cert:
        raise HTTPException(404, "인증 내역이 없습니다.")
    return vol, cert


def require_current_revision(cert, expected_revision):
    if (expected_revision is None and cert.revision > 1) or (expected_revision is not None and expected_revision != cert.revision):
        raise HTTPException(409, "새 수정본이 있습니다. 최신 보고서를 확인한 뒤 심사해 주세요.")


# 10. 활동 인증 목록 조회 (🌟 id==1 제거)
@router.get("/{volunteer_id}/certifications", response_model=List[VolunteerCertificationResponse])
def get_certifications(volunteer_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    query = db.query(VolunteerCertification).filter(VolunteerCertification.volunteer_id == volunteer_id)
    if not has_permission(current_user, "activities.manage"): # 🌟 수정됨
        query = query.filter(VolunteerCertification.user_id == current_user.id)
    return query.all()

# 11. 관리자 전용 개별 인증 승인
@router.post("/certifications/{cert_id}/approve")
def approve_certification(cert_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user), revision: Annotated[int | None, Query(ge=1)] = None, time_verified: bool = False):
    # 🌟 관리자 계정(이메일)도 통과하도록 예외 처리 추가
    if not (has_permission(current_user, "activities.manage")):
        raise HTTPException(status_code=403, detail="관리자 권한이 없습니다.")
    # (내용 기존 동일)
    vol, cert = lock_certification(cert_id, db)
    require_current_revision(cert, revision)
    if cert.user_id == current_user.id:
        raise HTTPException(403, "본인의 활동 인증은 다른 운영자가 승인해야 합니다.")
    if cert.status != "PENDING": raise HTTPException(status_code=400, detail="대기 중인 인증만 승인할 수 있습니다.")
    u = db.query(User).filter(User.id == cert.user_id).populate_existing().with_for_update().first()
    require_community_access(u)
    if vol.reward_policy == "TIME_V1" and vol.activity_type == "OFFICIAL":
        if not time_verified:
            raise HTTPException(422, "실제 참여 시간·증빙과 동일 활동의 중복 신청 여부를 확인해 주세요.")
        if not cert.activity_started_at or not cert.activity_ended_at:
            raise HTTPException(422, "실제 참여 시간이 없어 보고서 보완이 필요합니다.")
        overlap = db.query(VolunteerCertification.id).filter(
            VolunteerCertification.user_id == cert.user_id, VolunteerCertification.id != cert.id,
            VolunteerCertification.status == "APPROVED", VolunteerCertification.awarded_points > 0,
            VolunteerCertification.activity_started_at < cert.activity_ended_at,
            VolunteerCertification.activity_ended_at > cert.activity_started_at).first()
        if overlap:
            raise HTTPException(409, "이미 포인트를 받은 다른 활동과 참여 시간이 겹칩니다. 시간을 확인해 보완 요청해 주세요.")
    try:
        reward = 0 if cert.reward_processed else volunteer_reward_amount(vol, cert)
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    cert.status = "APPROVED"
    cert.reviewed_at = utc_now()
    already_processed = cert.reward_processed
    cert.reward_processed = True
    cert.awarded_points = reward
    if vol.reward_policy == "TIME_V1":
        if vol.reward_spent + reward > vol.reward_budget:
            raise HTTPException(409, "승인된 활동 예산을 초과합니다. 지급 내역을 확인해 주세요.")
        vol.reward_spent += reward
    if reward > 0:
        u.total_point += reward
        reason = f"[활동 #{vol.id} · 인증 #{cert.id}] '{vol.title}' 인증 승인 보상"
        db.add(PointHistory(user_id=u.id, amount=reward, description=reason))
        # 🌟 용 캐릭터 에너지를 위한 PointLog 추가!
        db.add(PointLog(user_id=u.id, amount=reward, description=reason))
    db.commit()
    message = f"인증 승인 완료 ({reward}P 지급)" if reward else "수정본 승인 완료 (포인트 중복 지급 없음)" if already_processed else "인증 승인 완료 (포인트 지급 대상이 아닌 활동)"
    if not reward and vol.reward_policy == "TIME_V1" and vol.reward_point > 0:
        message = "인증 승인 완료 (실제 활동 30분 미만으로 지급 포인트 0P)"
    return {"message": message, "awarded_points": reward}

# 11-2. 활동 인증 반려
@router.post("/certifications/{cert_id}/reject")
def reject_certification(
    cert_id: int,
    reason: Annotated[str, Query(max_length=1000)] = "",
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    revision: Annotated[int | None, Query(ge=1)] = None
):
    if not has_permission(current_user, "activities.manage"):
        raise HTTPException(status_code=403, detail="권한이 없습니다.")

    _, cert = lock_certification(cert_id, db)
    require_current_revision(cert, revision)
    if cert.user_id == current_user.id:
        raise HTTPException(403, "본인의 활동 인증은 다른 운영자가 심사해야 합니다.")

    if cert.status != "PENDING":
        raise HTTPException(status_code=400, detail="대기 중인 인증만 반려할 수 있습니다.")
    reason = reason.strip()
    if not reason:
        raise HTTPException(422, "반려 사유를 선택하거나 작성해 주세요.")
    if cert.reward_processed:
        raise HTTPException(409, "이미 승인 처리된 보고서는 반려할 수 없습니다.")
    cert.status, cert.reject_reason = "REJECTED", reason
    cert.reviewed_at = utc_now()
    cert.resubmission_deadline = cert.reviewed_at + REPORT_WINDOW
    cert.revision += 1

    # 🌟 기존에 만들어둔 알림 시스템 재활용 (유저 종 🔔 아이콘으로 전송)
    notif = Notification(
        user_id=cert.user_id,
        message=f"활동 인증이 반려되었습니다. 7일 안에 보완해 주세요. 사유: {reason}",
        link="/mypage?tab=MY_VOLUNTEERS"
    )
    db.add(notif)

    db.commit()
    return {"message": "인증이 반려되었습니다."}
