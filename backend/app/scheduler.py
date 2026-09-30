from datetime import datetime
from app.database import SessionLocal
from app.models import Volunteer, VolunteerApplication, User

def process_expired_volunteers():
    db = SessionLocal()
    try:
        now = datetime.now()
        
        # 1. 종료일(deadline)이 지났고, 아직 'COMPLETED' 상태가 아닌 공식 활동 조회
        # (주의: 모델의 마감일 컬럼명이 deadline이 아니라면 모델에 맞게 수정하세요)
        expired_activities = db.query(Volunteer).filter(
            Volunteer.activity_type == "OFFICIAL",
            Volunteer.status != "COMPLETED",
            Volunteer.deadline < now  
        ).all()

        for volunteer in expired_activities:
            # 2. 해당 활동의 신청자 목록 조회
            applications = db.query(VolunteerApplication).filter(
                VolunteerApplication.volunteer_id == volunteer.id
            ).all()

            reward = getattr(volunteer, 'reward_point', 0)
            
            # 3. 신청자들에게 포인트 일괄 지급
            if reward > 0:
                for app in applications:
                    user = db.query(User).filter(User.id == app.user_id).first()
                    if user:
                        user.total_point += reward
            
            # 4. 활동 상태를 종료로 변경
            volunteer.status = "COMPLETED"
            print(f"[스케줄러] 활동 ID {volunteer.id} 종료 및 포인트 지급 완료")
            
        db.commit()
    except Exception as e:
        db.rollback()
        print(f"[스케줄러 에러]: {e}")
    finally:
        db.close()