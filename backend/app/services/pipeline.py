"""PostgreSQL queue: atomic claims, bounded retries and restart recovery."""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from sqlalchemy import or_, and_, update
from sqlalchemy.dialects.postgresql import insert
from app.database import SessionLocal
from app.models import PipelineJob, ApiMetric, RoleAudit, NewsFeedback, NewsDailyStat, NewsArticle

KINDS = frozenset({"NEWS", "COUPONS", "LOCALS", "MISSIONS", "MAINTENANCE"})


def enqueue(db, kind, job_key, user_id=None):
    if kind not in KINDS:
        raise ValueError("Unknown job kind")
    now = datetime.utcnow()
    db.execute(insert(PipelineJob).values(kind=kind, job_key=job_key, requested_by=user_id,
        status="PENDING", attempts=0, available_at=now, created_at=now, result_count=0)
        .on_conflict_do_nothing(index_elements=[PipelineJob.job_key]))
    db.commit()
    return db.query(PipelineJob).filter_by(job_key=job_key).one()


def schedule(db, now=None):
    import os
    now = now or datetime.now(ZoneInfo("Asia/Seoul"))
    enqueue(db, "MISSIONS", "missions:" + now.strftime("%Y-%m-%dT%H:%M"))
    if now.hour >= 8:
        enqueue(db, "NEWS", "news:" + now.date().isoformat())
    enqueue(db, "MAINTENANCE", "maintenance:" + now.date().isoformat())
    if os.getenv("CATALOG_SYNC_ENABLED") == "1":
        for kind in ("COUPONS", "LOCALS"):
            enqueue(db, kind, kind.lower() + ":" + now.strftime("%Y-%m-%dT%H"))


def claim(db, now=None):
    now = now or datetime.utcnow()
    expired = and_(PipelineJob.status == "RUNNING", PipelineJob.locked_until <= now)
    db.query(PipelineJob).filter(expired, PipelineJob.attempts >= 3).update(
        {"status": "FAILED", "error_code": "LeaseExpired", "completed_at": now}, synchronize_session=False)
    job = db.query(PipelineJob).filter(PipelineJob.attempts < 3, or_(expired,
        and_(PipelineJob.status == "PENDING", PipelineJob.available_at <= now))).order_by(
        PipelineJob.available_at, PipelineJob.id).with_for_update(skip_locked=True).first()
    if job is None:
        db.commit()
        return None
    job.status, job.locked_until = "RUNNING", now + timedelta(minutes=10)
    job.attempts += 1
    identity = (job.id, job.kind, job.attempts)
    db.commit()
    return identity


def perform(kind):
    if kind == "NEWS":
        from app.services.news import collect_news
        result = collect_news()
        if result["status"] not in ("success", "already_completed"):
            raise RuntimeError("NewsUnavailable")
        return result["upserted"]
    if kind in ("COUPONS", "LOCALS"):
        from app.routers.shop import sync_coupons_logic, sync_locals_logic
        with SessionLocal() as db:
            return (sync_coupons_logic if kind == "COUPONS" else sync_locals_logic)(db)
    if kind == "MISSIONS":
        from app.services.mission_schedule import publish_due_missions
        with SessionLocal() as db:
            return publish_due_missions(db)
    if kind == "MAINTENANCE":
        from app.scheduler import process_expired_volunteers
        from app.services.withdrawals import refresh_report
        from app.services.issue_reminders import send_reminders
        process_expired_volunteers()
        with SessionLocal() as db:
            refresh_report(db)
            count = send_reminders(db)
            now = datetime.utcnow()
            db.query(ApiMetric).filter(ApiMetric.hour < now-timedelta(days=30)).delete()
            db.query(RoleAudit).filter(RoleAudit.created_at < now-timedelta(days=90)).delete()
            from app.services.news import archive_edition
            expired_news = db.query(NewsArticle).filter(NewsArticle.fetched_at < now-timedelta(days=30)).order_by(NewsArticle.id).with_for_update().all()
            archive_edition(db, expired_news)
            db.query(NewsArticle).filter(NewsArticle.id.in_([a.id for a in expired_news])).delete(synchronize_session=False)
            db.query(NewsFeedback).filter(NewsFeedback.updated_at < now-timedelta(days=30)).delete()
            db.query(NewsDailyStat).filter(NewsDailyStat.edition_date < datetime.now(ZoneInfo("Asia/Seoul")).date()-timedelta(days=365)).delete()
            db.query(PipelineJob).filter(PipelineJob.completed_at < now-timedelta(days=30)).delete()
            db.commit()
            return count
    raise ValueError("Unknown job kind")


def run_one():
    with SessionLocal() as db:
        identity = claim(db)
    if identity is None:
        return False
    job_id, kind, attempt = identity
    try:
        count = perform(kind)
        values = dict(status="SUCCEEDED", completed_at=datetime.utcnow(), result_count=count, error_code=None)
    except Exception as error:
        import logging
        code = type(error).__name__
        logging.getLogger("app.pipeline").error("pipeline_job_failed kind=%s job_id=%d attempt=%d error_type=%s", kind, job_id, attempt, code)
        values = dict(status="FAILED" if attempt >= 3 else "PENDING", error_code=code,
            available_at=datetime.utcnow()+timedelta(seconds=30 * 2**(attempt-1)),
            completed_at=datetime.utcnow() if attempt >= 3 else None)
    with SessionLocal() as db:
        db.execute(update(PipelineJob).where(PipelineJob.id == job_id, PipelineJob.status == "RUNNING",
            PipelineJob.attempts == attempt).values(**values, locked_until=None))
        db.commit()
    return True
