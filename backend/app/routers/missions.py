from app.permissions import has_permission, permission_dependency
from app.security import require_community_access
from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, status, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
import datetime
import uuid
import os
import pytz

# 🌟 주석 해제 및 필수 모델/함수 완벽 임포트 (경로는 프로젝트에 맞게 수정)
from app.database import get_db
# 유저 인증 함수가 있는 경로에 맞게 수정하세요 (예: from app.auth import get_current_user)
from app.dependencies import get_current_user, get_current_admin
from app.models import DailyMission, MissionVerification, User, PointHistory, Notification, get_kst_now, PointLog

router = APIRouter(prefix="/missions", tags=["Missions"])

UPLOAD_DIR = "uploads/missions"
os.makedirs(UPLOAD_DIR, exist_ok=True)

def get_kst_today_str():
    return datetime.datetime.now(pytz.timezone('Asia/Seoul')).strftime("%Y-%m-%d")

# --- 미션 생성용 데이터 형식(Schema) 정의 ---
class MissionCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=10000)
    reward_points: int = Field(ge=0, le=1000000000, strict=True)
    mission_date: str

    @field_validator("title", "description")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("빈 제목이나 내용을 입력할 수 없습니다.")
        return value.strip()

    @field_validator("mission_date")
    @classmethod
    def valid_date(cls, value):
        parsed = datetime.date.fromisoformat(value)
        if parsed.isoformat() != value:
            raise ValueError("날짜는 YYYY-MM-DD 형식이어야 합니다.")
        return value

# ---------------------------------------------------------
# 1. 오늘의 미션 및 내 인증 상태 조회 (유저용)
# ---------------------------------------------------------
@router.get("/daily")
def get_daily_mission(
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    today_str = get_kst_today_str()
    
    # 1) 오늘 활성화된 미션 조회 (models.py의 DailyMission 사용)
    mission = db.query(DailyMission).filter(
        DailyMission.mission_date == today_str,
        DailyMission.is_active == True
    ).first()

    if not mission:
        return {"mission": None, "verification": None}

    # 2) 현재 유저의 오늘 제출 내역 조회
    verification = db.query(MissionVerification).filter(
        MissionVerification.user_id == current_user.id,
        MissionVerification.mission_id == mission.id,
        MissionVerification.mission_date == today_str
    ).populate_existing().with_for_update().first()

    return {
        "mission": mission,
        "verification": verification
    }

# ---------------------------------------------------------
# 2. 사진 인증 제출 (유저용)
# ---------------------------------------------------------
@router.post("/{mission_id}/verify")
def verify_mission(
    mission_id: int, 
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    require_community_access(current_user)
    today_str = get_kst_today_str()

    # 1) 해당 미션이 오늘 미션이 맞는지 검증
    mission = db.query(DailyMission).filter(DailyMission.id == mission_id, DailyMission.is_active == True).with_for_update().first()
    if not mission or mission.mission_date != today_str:
        raise HTTPException(status_code=400, detail="유효하지 않거나 종료된 미션입니다.")

    # 🌟 2) 기존 인증 내역 검증 (반려된 경우만 재제출 통과)
    existing = db.query(MissionVerification).filter(
        MissionVerification.user_id == current_user.id,
        MissionVerification.mission_id == mission_id,
        MissionVerification.mission_date == today_str
    ).populate_existing().with_for_update().first()
    
    # 기록이 있는데 반려된 상태가 아니라면(대기 중이거나 이미 승인됨) 에러 발생
    if existing and existing.status != "REJECTED":
        raise HTTPException(status_code=400, detail="오늘 이미 이 미션에 인증을 제출하셨습니다.")

    from app.uploads import read_image, commit_submission
    file_bytes, ext = read_image(file)

    # 4) 파일명 난수화 및 저장 (UUID)
    unique_filename = f"{uuid.uuid4().hex}.{ext}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)
    
    with open(file_path, "wb") as f:
        f.write(file_bytes)
    file_url = f"/uploads/missions/{unique_filename}"

    # 🌟 5) DB 저장 (기존 반려 내역이 있으면 덮어쓰기, 없으면 새로 생성)
    old_file = existing.photo_url if existing else None
    if existing and existing.status == "REJECTED":
        existing.photo_url = file_url
        existing.status = "PENDING"
        existing.submitted_at = get_kst_now()  # 제출 시간 갱신
        existing.reject_reason = None          # 반려 사유 초기화
    else:
        new_verification = MissionVerification(
            mission_id=mission_id,
            user_id=current_user.id,
            photo_url=file_url,
            mission_date=today_str,
            status="PENDING"
        )
        db.add(new_verification)

    commit_submission(db, file_path, old_file)

    return {"status": "success", "message": "인증 제출이 완료되었습니다. 관리자 승인 대기 중입니다."}
    
# ---------------------------------------------------------
# 3. 미션 인증 승인 (관리자 전용)
# ---------------------------------------------------------
@router.post("/verifications/{verify_id}/approve")
def approve_mission(
    verify_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(permission_dependency("missions.manage"))
):
    verification = db.query(MissionVerification).filter(MissionVerification.id == verify_id).populate_existing().with_for_update().first()
    if not verification:
        raise HTTPException(status_code=404, detail="인증 내역을 찾을 수 없습니다.")
    if verification.user_id == admin.id:
        raise HTTPException(403, "본인의 활동 인증은 다른 운영자가 승인해야 합니다.")
    
    # 🌟 [핵심 차단 로직] 이미 승인된 상태라면 즉시 튕겨냅니다.
    if verification.status == "APPROVED":
        raise HTTPException(status_code=400, detail="이미 승인되어 포인트가 지급된 인증입니다.")
    if verification.status != "PENDING":
        raise HTTPException(status_code=400, detail="대기 중인 인증만 처리할 수 있습니다.")

    mission = db.query(DailyMission).filter(DailyMission.id == verification.mission_id).first()
    user = db.query(User).filter(User.id == verification.user_id).populate_existing().with_for_update().first()

    require_community_access(user)
    if not mission or not 0 <= mission.reward_points <= 1000000000:
        raise HTTPException(400, "미션 보상 설정을 확인해 주세요.")

    # 1) 상태 업데이트
    verification.status = "APPROVED"
    verification.reviewed_at = get_kst_now()
    verification.reviewed_by = admin.id

    # 2) 포인트 지급
    user.total_point += mission.reward_points
    
    # 🌟 PointHistory에 어떤 미션(mission.id)으로 받은 포인트인지 명확히 기록
    point_history = PointHistory(
        user_id=user.id, 
        amount=mission.reward_points, 
        description=f"[미션 #{mission.id}] 데일리 미션 승인: {mission.title}"
    )
    db.add(point_history)

    # 🌟 용 캐릭터 에너지를 위한 PointLog 추가!
    point_log = PointLog(
        user_id=user.id, 
        amount=mission.reward_points, 
        description=f"[미션 #{mission.id}] 승인 완료"
    )
    db.add(point_log)
    
    # 🌟 유저에게 기분 좋은 승인 알림 보내기 (추가)
    db.add(Notification(user_id=user.id, message=f"'{mission.title}' 미션이 승인되어 {mission.reward_points}P가 지급되었습니다! 🎉"))
    
    db.commit()

    return {"status": "success", "message": "승인 완료 및 포인트 지급이 처리되었습니다."}


# ---------------------------------------------------------
# 4. 미션 인증 반려 (관리자 전용)
# ---------------------------------------------------------
@router.post("/verifications/{verify_id}/reject")
def reject_mission(
    verify_id: int,
    reject_reason: str, # Body나 Query로 사유 받기
    db: Session = Depends(get_db),
    admin: User = Depends(permission_dependency("missions.manage"))
):
    verification = db.query(MissionVerification).filter(MissionVerification.id == verify_id).populate_existing().with_for_update().first()
    if not verification or verification.status != "PENDING":
        raise HTTPException(status_code=400, detail="유효하지 않거나 이미 처리된 인증입니다.")

    verification.status = "REJECTED"
    verification.reject_reason = reject_reason
    verification.reviewed_at = get_kst_now() # 🌟 models.py에서 임포트한 함수 사용
    verification.reviewed_by = admin.id

    # 알림 생성
    db.add(Notification(user_id=verification.user_id, message="데일리 미션 인증이 반려되었습니다. 사유를 확인해주세요."))

    db.commit()
    return {"status": "success", "message": "반려 처리되었습니다."}

# ---------------------------------------------------------
# [관리자 전용] 데일리 미션 등록
# ---------------------------------------------------------
class MissionScheduleBatch(BaseModel):
    missions: list[MissionCreateRequest] = Field(min_length=1, max_length=366)


@router.post("/admin/schedule")
def schedule_missions(payload: MissionScheduleBatch, db: Session = Depends(get_db), admin: User = Depends(permission_dependency("missions.manage"))):
    from app.services.mission_schedule import KST
    today = datetime.datetime.now(KST).date()
    dates = [item.mission_date for item in payload.missions]
    if len(set(dates)) != len(dates):
        raise HTTPException(422, "요청에 같은 날짜가 중복되어 있습니다.")
    pending, unchanged = [], 0
    for item in payload.missions:
        day = datetime.date.fromisoformat(item.mission_date)
        if not today <= day <= today + datetime.timedelta(days=365):
            raise HTTPException(422, "예약은 오늘부터 365일 이내 날짜만 가능합니다.")
        existing = db.query(DailyMission).filter(DailyMission.mission_date == item.mission_date).first()
        if existing:
            if (existing.title, existing.description, existing.reward_points) != (item.title, item.description, item.reward_points):
                raise HTTPException(409, f"{item.mission_date}에 다른 미션이 있습니다. 기존 내용을 확인해 주세요.")
            if not existing.is_active and existing.scheduled_publish_at is None:
                raise HTTPException(409, f"{item.mission_date}의 기존 미션은 비활성 상태입니다. 관리자 확인이 필요합니다.")
            unchanged += 1
            continue
        publish_at = datetime.datetime.combine(day, datetime.time(8), tzinfo=KST).astimezone(datetime.timezone.utc).replace(tzinfo=None)
        pending.append(DailyMission(**item.model_dump(), is_active=False, scheduled_publish_at=publish_at))
    db.add_all(pending)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "해당 날짜의 미션이 동시에 등록되었습니다. 목록을 확인하고 다시 요청해 주세요.") from None
    return {"created": len(pending), "unchanged": unchanged, "message": "예약을 저장했습니다. 해당 날짜 오전 8시부터 자동 공개합니다."}


@router.delete("/admin/schedule/{mission_id}")
def cancel_scheduled_mission(mission_id: int, db: Session = Depends(get_db), admin: User = Depends(permission_dependency("missions.manage"))):
    row = db.query(DailyMission).filter(DailyMission.id == mission_id).with_for_update().first()
    if not row:
        raise HTTPException(404, "예약 미션을 찾을 수 없습니다.")
    if row.is_active or row.scheduled_publish_at is None:
        raise HTTPException(409, "이미 공개된 미션은 예약 취소할 수 없습니다.")
    db.delete(row)
    db.commit()
    return {"message": "예약을 취소했습니다."}


@router.post("/admin/create")
def create_mission_admin(
    req: MissionCreateRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(permission_dependency("missions.manage"))
):
    # 같은 날짜에 이미 미션이 있는지 확인 (하루에 하나의 미션만)
    existing = db.query(DailyMission).filter(DailyMission.mission_date == req.mission_date).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"{req.mission_date} 에는 이미 등록된 미션이 있습니다.")
        
    new_mission = DailyMission(
        title=req.title,
        description=req.description,
        reward_points=req.reward_points,
        mission_date=req.mission_date,
        is_active=True
    )
    db.add(new_mission)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "해당 날짜에 이미 등록된 미션이 있습니다.")
    
    return {"status": "success", "message": "새로운 데일리 미션이 등록되었습니다!"}


def editable_mission(db: Session, mission_id: int):
    row = db.query(DailyMission).filter(DailyMission.id == mission_id).with_for_update().first()
    if not row:
        raise HTTPException(404, "미션을 찾을 수 없습니다.")
    if db.query(MissionVerification.id).filter(MissionVerification.mission_id == mission_id).first():
        raise HTTPException(409, "참여 인증이 제출된 미션은 기록과 보상 보호를 위해 수정하거나 삭제할 수 없습니다.")
    return row


@router.put("/admin/{mission_id}")
def update_mission(mission_id: int, req: MissionCreateRequest,
                   db: Session = Depends(get_db), admin: User = Depends(permission_dependency("missions.manage"))):
    from app.services.mission_schedule import KST
    row = editable_mission(db, mission_id)
    day = datetime.date.fromisoformat(req.mission_date)
    today = datetime.datetime.now(KST).date()
    if not today <= day <= today + datetime.timedelta(days=365):
        raise HTTPException(422, "수정 날짜는 오늘부터 365일 이내만 가능합니다.")
    # A published mission stays published when its date is unchanged.
    reschedule = row.scheduled_publish_at is not None or row.mission_date != req.mission_date
    for key, value in req.model_dump().items():
        setattr(row, key, value)
    if reschedule:
        row.is_active = False
        row.scheduled_publish_at = datetime.datetime.combine(day, datetime.time(8), tzinfo=KST).astimezone(datetime.timezone.utc).replace(tzinfo=None)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "해당 날짜에 이미 등록된 미션이 있습니다.") from None
    return {"message": "미션을 수정했습니다."}


@router.delete("/admin/{mission_id}")
def delete_mission(mission_id: int, db: Session = Depends(get_db), admin: User = Depends(permission_dependency("missions.manage"))):
    row = editable_mission(db, mission_id)
    db.delete(row)
    db.commit()
    return {"message": "미션을 삭제했습니다."}


@router.get("/verifications")
def get_pending_verifications(
    db: Session = Depends(get_db),
    admin: User = Depends(permission_dependency("missions.manage")),
    page: int = Query(1, ge=1), limit: int = Query(100, ge=1, le=100)
):
    rows = (db.query(MissionVerification, User, DailyMission)
        .join(User, User.id == MissionVerification.user_id)
        .join(DailyMission, DailyMission.id == MissionVerification.mission_id)
        .filter(MissionVerification.status == "PENDING")
        .order_by(MissionVerification.id).offset((page - 1) * limit).limit(limit).all())
    result = []
    for v, user, mission in rows:
        result.append({
            "id": v.id,
            "mission_title": mission.title,
            "user_email": user.display_email,
            "user_id": user.id, "can_view_member": admin.is_admin,
            "user_nickname": user.nickname or "동네 이웃",
            "photo_url": v.photo_url,
            "submitted_at": v.submitted_at.strftime("%Y-%m-%d %H:%M:%S") if v.submitted_at else "",
            "mission_date": v.mission_date
        })
        
    return result

# ---------------------------------------------------------
# [관리자 전용] 데일리 미션 전체 목록 조회
# ---------------------------------------------------------
@router.get("/admin/list")
def get_admin_mission_list(
    db: Session = Depends(get_db),
    admin: User = Depends(permission_dependency("missions.manage"))
):
    # 최신 날짜순으로 정렬하여 모든 미션 반환
    missions = db.query(DailyMission).order_by(DailyMission.mission_date.desc()).all()
    return missions
