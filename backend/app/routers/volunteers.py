from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel

from fastapi import File, UploadFile, Form # 👈 파일 상단에 import 추가
import shutil
import uuid

import math
from app.database import get_db
from app.models import Volunteer, VolunteerApplication, User, VolunteerCertification, PointHistory
from app.schemas import VolunteerCreate, VolunteerResponse, VolunteerApplicationResponse, VolunteerUpdate, VolunteerCertificationCreate, VolunteerCertificationResponse, VolunteerListResponse
from app.security import get_current_user

router = APIRouter(prefix="/volunteers", tags=["Volunteers"])

# 공식 활동 승격을 위한 요청 스키마
class PromoteRequest(BaseModel):
    reward_point: int

# 1. 참여/봉사 목록 조회
@router.get("", response_model=VolunteerListResponse)
@router.get("/", response_model=VolunteerListResponse)
def get_volunteers(
    region_id: Optional[int] = None, 
    activity_type: Optional[str] = None, 
    search: Optional[str] = None, # 👈 검색어 추가
    page: int = 1,                # 👈 페이지 추가
    limit: int = 10,              # 👈 한 페이지당 개수
    db: Session = Depends(get_db)
):
    query = db.query(Volunteer)
    if region_id: query = query.filter(Volunteer.region_id == region_id)
    if activity_type: query = query.filter(Volunteer.activity_type == activity_type)
    if search: query = query.filter(Volunteer.title.ilike(f"%{search}%")) # 검색 적용
        
    total_count = query.count()
    total_pages = math.ceil(total_count / limit) if total_count > 0 else 1
    
    # 페이지네이션(offset, limit) 적용
    volunteers = query.order_by(Volunteer.created_at.desc()).offset((page - 1) * limit).limit(limit).all()
    
    result = []
    for vol in volunteers:
        count = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == vol.id).count()
        vol_dict = {
            "id": vol.id, "title": vol.title, "content": vol.content, "location": vol.location,
            "capacity": vol.capacity, "activity_type": vol.activity_type, "reward_point": vol.reward_point,
            "status": vol.status, "start_date": vol.start_date, "end_date": vol.end_date,
            "user_id": vol.user_id, "region_id": vol.region_id, "created_at": vol.created_at,
            "app_count": count
        }
        result.append(vol_dict)
        
    return {"total_count": total_count, "total_pages": total_pages, "current_page": page, "items": result}

# 2. 활동 등록 (권한에 따른 타입/포인트 강제 할당)
@router.post("", response_model=VolunteerResponse)
@router.post("/", response_model=VolunteerResponse)
def create_volunteer(
    vol_in: VolunteerCreate, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    is_admin = (current_user.id == 1) # 1번 유저를 관리자로 지정

    # 일반 사용자는 무조건 '주민 활동(COMMUNITY)'에 포인트 0으로 강제 고정
    if not is_admin:
        vol_in.activity_type = "COMMUNITY"
        vol_in.reward_point = 0
    else:
        # 관리자는 프론트에서 보낸 타입(OFFICIAL)과 포인트를 인정
        pass

    new_vol = Volunteer(
        title=vol_in.title,
        content=vol_in.content,
        location=vol_in.location,
        capacity=vol_in.capacity,
        activity_type=vol_in.activity_type,
        reward_point=vol_in.reward_point,
        start_date=vol_in.start_date, # 👈 추가
        end_date=vol_in.end_date,     # 👈 추가
        user_id=current_user.id,
        region_id=current_user.region_id,
        issue_id=vol_in.issue_id
    )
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
    current_user: User = Depends(get_current_user)
):
    if current_user.id != 1:
        raise HTTPException(status_code=403, detail="관리자 권한이 없습니다.")

    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    if vol.activity_type == "OFFICIAL":
        raise HTTPException(status_code=400, detail="이미 공식 활동입니다.")

    # 공식 활동으로 변경하고 포인트 부여
    vol.activity_type = "OFFICIAL"
    vol.reward_point = req.reward_point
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
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
        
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
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
        
    now = datetime.utcnow()
    if now >= vol.end_date:
        raise HTTPException(status_code=400, detail="이미 시작된 활동은 취소할 수 없습니다.")
        
    app = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == volunteer_id, VolunteerApplication.user_id == current_user.id).first()
    if not app: raise HTTPException(status_code=400, detail="신청 내역이 없습니다.")
        
    cert = db.query(VolunteerCertification).filter(VolunteerCertification.volunteer_id == volunteer_id, VolunteerCertification.user_id == current_user.id).first()
    if cert: db.delete(cert) # 작성중이던 인증글이 있다면 같이 삭제
        
    db.delete(app)
    db.commit()
    return {"message": "신청이 취소되었습니다."}

# --- [상세 페이지용 API 추가] ---

# 5. 특정 참여/봉사 활동 상세 조회
@router.get("/{volunteer_id}", response_model=VolunteerResponse)
def get_volunteer(volunteer_id: int, db: Session = Depends(get_db)):
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    return vol

# 6. 현재 신청 현황 및 내 신청 여부 조회
@router.get("/{volunteer_id}/status")
def get_volunteer_status(volunteer_id: int, user_id: int = 0, db: Session = Depends(get_db)):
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

# 7. 활동 삭제 (작성자 또는 관리자)
@router.delete("/{volunteer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_volunteer(
    volunteer_id: int, 
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    
    # 작성자 본인이거나 관리자(1번 유저)만 삭제 가능
    if vol.user_id != current_user.id and current_user.id != 1:
        raise HTTPException(status_code=403, detail="삭제 권한이 없습니다.")
    
    db.delete(vol)
    db.commit()
    return None

# 7-2. 활동 수정 (작성자 또는 관리자)
@router.patch("/{volunteer_id}", response_model=VolunteerResponse)
def update_volunteer(
    volunteer_id: int, 
    vol_in: VolunteerUpdate,
    db: Session = Depends(get_db), 
    current_user: User = Depends(get_current_user)
):
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol:
        raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")
    
    # 작성자 본인이거나 관리자(1번 유저)만 수정 가능
    if vol.user_id != current_user.id and current_user.id != 1:
        raise HTTPException(status_code=403, detail="수정 권한이 없습니다.")
    
    # 전달받은 값만 업데이트
    if vol_in.title is not None: vol.title = vol_in.title
    if vol_in.content is not None: vol.content = vol_in.content
    if vol_in.location is not None: vol.location = vol_in.location
    if vol_in.capacity is not None: vol.capacity = vol_in.capacity
    if vol_in.start_date is not None: vol.start_date = vol_in.start_date # 👈 추가
    if vol_in.end_date is not None: vol.end_date = vol_in.end_date       # 👈 추가

    db.commit()
    db.refresh(vol)
    return vol

from app.models import PointHistory # 파일 맨 위 import 영역에 추가하세요 (있으면 생략)

# 8. 활동 마감 및 포인트 일괄 지급 (관리자 또는 주최자)
@router.post("/{volunteer_id}/complete")
def complete_volunteer_and_give_points(volunteer_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    if current_user.id != 1 and vol.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="활동 마감 권한이 없습니다.")
    if vol.status == "COMPLETED":
        raise HTTPException(status_code=400, detail="이미 마감된 활동입니다.")

    # 🌟 [추가] 일반 주최자가 공식(포인트) 활동을 강제 마감하려고 할 때 차단
    if vol.activity_type == "OFFICIAL" and current_user.id != 1:
        raise HTTPException(status_code=403, detail="공식 활동의 마감 및 포인트 일괄 지급은 관리자만 가능합니다.")

    vol.status = "COMPLETED"
    given_count = 0
    
    # 공식 활동이고 관리자일 경우 참여자 일괄 포인트 지급
    if vol.activity_type == "OFFICIAL" and vol.reward_point > 0 and current_user.id == 1:
        applications = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == volunteer_id).all()
        for app in applications:
            u = db.query(User).filter(User.id == app.user_id).first()
            if u:
                u.total_point += vol.reward_point
                db.add(PointHistory(user_id=u.id, amount=vol.reward_point, description=f"공식 활동 '{vol.title}' 일괄 마감 보상"))
                given_count += 1
            
    db.commit()
    if given_count > 0:
        return {"message": f"활동이 마감되었습니다. ({given_count}명 포인트 지급 완료)"}
    return {"message": "주민 활동이 성공적으로 마감되었습니다."}

# 9. 활동 인증글 작성 (기간 무관, 주최자/신청자 모두 가능)
@router.post("/{volunteer_id}/certifications")
def create_certification_with_file(
    volunteer_id: int, content: str = Form(...), file: UploadFile = File(None),
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    vol = db.query(Volunteer).filter(Volunteer.id == volunteer_id).first()
    if not vol: raise HTTPException(status_code=404, detail="활동을 찾을 수 없습니다.")

    # 주최자이거나 신청자인지 확인
    is_host = (vol.user_id == current_user.id)
    is_applicant = db.query(VolunteerApplication).filter(VolunteerApplication.volunteer_id == volunteer_id, VolunteerApplication.user_id == current_user.id).first()

    if not is_host and not is_applicant: 
        raise HTTPException(status_code=400, detail="해당 활동의 참여자 또는 주최자만 인증할 수 있습니다.")

    existing = db.query(VolunteerCertification).filter(VolunteerCertification.volunteer_id == volunteer_id, VolunteerCertification.user_id == current_user.id).first()
    if existing:
        if existing.status == "REJECTED": db.delete(existing); db.commit()
        else: raise HTTPException(status_code=400, detail="이미 인증글을 작성하셨습니다.")
            
    image_url = None
    if file:
        file_name = f"{uuid.uuid4()}.{file.filename.split('.')[-1]}"
        file_location = f"uploads/{file_name}"
        with open(file_location, "wb+") as file_object: shutil.copyfileobj(file.file, file_object)
        image_url = f"/{file_location}"

    db.add(VolunteerCertification(volunteer_id=volunteer_id, user_id=current_user.id, content=content, image_url=image_url))
    db.commit()
    return {"message": "인증 제출이 완료되었습니다. 관리자 승인 후 포인트가 지급됩니다."}


# 10. 활동 인증 목록 조회 (관리자는 전부, 일반 시민은 본인 것만)
@router.get("/{volunteer_id}/certifications", response_model=List[VolunteerCertificationResponse])
def get_certifications(
    volunteer_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    query = db.query(VolunteerCertification).filter(VolunteerCertification.volunteer_id == volunteer_id)
    if current_user.id != 1:
        query = query.filter(VolunteerCertification.user_id == current_user.id)
    return query.all()

# 11. [관리자 전용] 개별 인증 승인 및 포인트 지급
@router.post("/certifications/{cert_id}/approve")
def approve_certification(cert_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.id != 1: raise HTTPException(status_code=403, detail="관리자 권한이 없습니다.")

    cert = db.query(VolunteerCertification).filter(VolunteerCertification.id == cert_id).first()
    if not cert: raise HTTPException(status_code=404, detail="인증글을 찾을 수 없습니다.")
    if cert.status == "APPROVED": raise HTTPException(status_code=400, detail="이미 승인된 인증입니다.")

    vol = db.query(Volunteer).filter(Volunteer.id == cert.volunteer_id).first()
    u = db.query(User).filter(User.id == cert.user_id).first()

    cert.status = "APPROVED"

    # 공식 활동이면 개별 인증 시에도 포인트 지급
    if vol.activity_type == "OFFICIAL" and vol.reward_point > 0:
        u.total_point += vol.reward_point
        db.add(PointHistory(user_id=u.id, amount=vol.reward_point, description=f"공식 활동 '{vol.title}' 인증 승인 보상"))

    db.commit()
    return {"message": "승인 완료 (포인트 지급됨)"}

# 11-2. 활동 인증 반려 (관리자 전용)
@router.post("/certifications/{cert_id}/reject")
def reject_certification(cert_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.id != 1: raise HTTPException(status_code=403, detail="권한이 없습니다.")
    cert = db.query(VolunteerCertification).filter(VolunteerCertification.id == cert_id).first()
    if not cert: raise HTTPException(status_code=404, detail="인증 내역이 없습니다.")
    
    cert.status = "REJECTED"
    db.commit()
    return {"message": "인증이 반려되었습니다."}