from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, Volunteer, VolunteerApplication, VolunteerCertification, MissionVerification
from app.security import get_current_user
from app.services.issue_reminders import due_followups

router = APIRouter(prefix="/community", tags=["Community"])


@router.get("/me")
def my_community(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    due = due_followups(db, user.id).order_by("next_check_on", "outcome_id").limit(5).all()
    activities = db.query(Volunteer).join(VolunteerApplication, VolunteerApplication.volunteer_id == Volunteer.id).filter(
        VolunteerApplication.user_id == user.id, VolunteerApplication.status.in_(["APPLIED", "APPROVED"]),
        Volunteer.end_date >= datetime.utcnow(), Volunteer.status != "COMPLETED").order_by(Volunteer.start_date).limit(3).all()
    completed = db.query(VolunteerCertification).filter_by(user_id=user.id, status="APPROVED").count()
    completed += db.query(MissionVerification).filter_by(user_id=user.id, status="APPROVED").count()
    next_goal = next((goal for goal in (1, 3, 10, 30, 100) if goal > completed), None)
    return {"followups": [{"id": row.id, "title": row.title, "due_on": row.next_check_on} for row in due],
        "activities": [{"id": v.id, "title": v.title, "start_date": v.start_date} for v in activities],
        "approved_activities": completed, "next_goal": next_goal,
        "notice": "승인된 활동과 미션의 누적 기록이에요. 쉬어도 기록은 줄어들지 않아요."}
