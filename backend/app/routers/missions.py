from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, status
from pydantic import BaseModel # 🌟 Base가 아니라 BaseModel로 수정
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

ALLOWED_EXTENSIONS = {"jpg", "jpeg", "png", "webp"}
MAX_FILE_SIZE = 5 * 1024 * 1024 # 5MB
UPLOAD_DIR = "uploads/missions"
os.makedirs(UPLOAD_DIR, exist_ok=True)

def get_kst_today_str():
    return datetime.datetime.now(pytz.timezone('Asia/Seoul')).strftime("%Y-%m-%d")

# --- 미션 생성용 데이터 형식(Schema) 정의 ---
class MissionCreateRequest(BaseModel):
    title: str
    description: str
    reward_points: int
    mission_date: str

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
    ).first()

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
    today_str = get_kst_today_str()

    # 1) 해당 미션이 오늘 미션이 맞는지 검증
    mission = db.query(DailyMission).filter(DailyMission.id == mission_id, DailyMission.is_active == True).first()
    if not mission or mission.mission_date != today_str:
        raise HTTPException(status_code=400, detail="유효하지 않거나 종료된 미션입니다.")

    # 🌟 2) 기존 인증 내역 검증 (반려된 경우만 재제출 통과)
    existing = db.query(MissionVerification).filter(
        MissionVerification.user_id == current_user.id,
        MissionVerification.mission_id == mission_id,
        MissionVerification.mission_date == today_str
    ).first()
    
    # 기록이 있는데 반려된 상태가 아니라면(대기 중이거나 이미 승인됨) 에러 발생
    if existing and existing.status != "REJECTED":
        raise HTTPException(status_code=400, detail="오늘 이미 이 미션에 인증을 제출하셨습니다.")

    # 3) 파일 검증 (확장자 및 용량)
    ext = file.filename.split('.')[-1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="jpg, jpeg, png, webp 파일만 업로드 가능합니다.")
    
    file_bytes = file.file.read()
    if len(file_bytes) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="파일 크기는 5MB를 초과할 수 없습니다.")

    # 4) 파일명 난수화 및 저장 (UUID)
    unique_filename = f"{uuid.uuid4().hex}.{ext}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)
    
    with open(file_path, "wb") as f:
        f.write(file_bytes)
    file_url = f"/static/uploads/missions/{unique_filename}"

    # 🌟 5) DB 저장 (기존 반려 내역이 있으면 덮어쓰기, 없으면 새로 생성)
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

    db.commit()

    return {"status": "success", "message": "인증 제출이 완료되었습니다. 관리자 승인 대기 중입니다."}
    
# ---------------------------------------------------------
# 3. 미션 인증 승인 (관리자 전용)
# ---------------------------------------------------------
@router.post("/verifications/{verify_id}/approve")
def approve_mission(
    verify_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    verification = db.query(MissionVerification).filter(MissionVerification.id == verify_id).first()
    if not verification:
        raise HTTPException(status_code=404, detail="인증 내역을 찾을 수 없습니다.")
    
    # 🌟 [핵심 차단 로직] 이미 승인된 상태라면 즉시 튕겨냅니다.
    if verification.status == "APPROVED":
        raise HTTPException(status_code=400, detail="이미 승인되어 포인트가 지급된 인증입니다.")
    if verification.status != "PENDING":
        raise HTTPException(status_code=400, detail="대기 중인 인증만 처리할 수 있습니다.")

    mission = db.query(DailyMission).filter(DailyMission.id == verification.mission_id).first()
    user = db.query(User).filter(User.id == verification.user_id).first()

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
    admin: User = Depends(get_current_admin)
):
    verification = db.query(MissionVerification).filter(MissionVerification.id == verify_id).first()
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
@router.post("/admin/create")
def create_mission_admin(
    req: MissionCreateRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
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
    db.commit()
    
    return {"status": "success", "message": "새로운 데일리 미션이 등록되었습니다!"}


@router.get("/verifications")
def get_pending_verifications(
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin) # 관리자만 접근 가능
):
    # PENDING 상태인 인증 내역을 모두 가져옵니다.
    verifications = db.query(MissionVerification).filter(MissionVerification.status == "PENDING").all()
    
    result = []
    for v in verifications:
        user = db.query(User).filter(User.id == v.user_id).first()
        mission = db.query(DailyMission).filter(DailyMission.id == v.mission_id).first()
        
        result.append({
            "id": v.id,
            "mission_title": mission.title,
            "user_email": user.email,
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
    admin: User = Depends(get_current_admin)
):
    # 최신 날짜순으로 정렬하여 모든 미션 반환
    missions = db.query(DailyMission).order_by(DailyMission.mission_date.desc()).all()
    return missions