"""Close expired activities; rewards are only issued on certification approval."""
import logging
from datetime import datetime
from app.database import SessionLocal
from app.models import Volunteer


def process_expired_volunteers():
    with SessionLocal() as db:
        count = db.query(Volunteer).filter(
            Volunteer.status != "COMPLETED", Volunteer.end_date < datetime.utcnow()
        ).update({"status": "COMPLETED"}, synchronize_session=False)
        db.commit()
    logging.getLogger("app.scheduler").info("activities_closed count=%d", count)
