"""Publish only today's reserved mission, atomically, at/after 08:00 KST."""
import logging
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from app.models import DailyMission

KST = ZoneInfo("Asia/Seoul")


def publish_due_missions(db, now=None):
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError("Timezone-aware time required")
    local = now.astimezone(KST)
    if local.hour < 8:
        return 0
    count = db.query(DailyMission).filter(
        DailyMission.is_active.is_(False),
        DailyMission.mission_date == local.date().isoformat(),
        DailyMission.scheduled_publish_at <= now.astimezone(timezone.utc).replace(tzinfo=None),
    ).update({DailyMission.is_active: True, DailyMission.scheduled_publish_at: None}, synchronize_session=False)
    db.commit()
    return count


def scheduled_publish_missions():
    from app.database import SessionLocal
    try:
        with SessionLocal() as db:
            count = publish_due_missions(db)
        if count:
            logging.getLogger("uvicorn.error").info("daily_missions_published count=%d", count)
    except Exception as error:
        # Retry on the next minute; do not put database values or credentials in logs.
        logging.getLogger("uvicorn.error").error("daily_mission_publish_failed error_type=%s", type(error).__name__)
