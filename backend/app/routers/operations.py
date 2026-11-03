from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.database import get_db
from app.models import PipelineJob, ApiMetric
from app.permissions import permission_dependency
from app.services.pipeline import enqueue

router = APIRouter(prefix="/admin/operations", tags=["Operations"], dependencies=[Depends(permission_dependency("operations.manage"))])


@router.get("")
def operations(db: Session = Depends(get_db)):
    jobs = db.query(PipelineJob).order_by(PipelineJob.id.desc()).limit(30).all()
    metrics = db.query(ApiMetric.method, ApiMetric.route, ApiMetric.status,
        func.sum(ApiMetric.count), func.sum(ApiMetric.total_ms), func.max(ApiMetric.max_ms)).filter(
        ApiMetric.hour >= datetime.utcnow()-timedelta(hours=24)).group_by(ApiMetric.method, ApiMetric.route, ApiMetric.status).all()
    return {"jobs": [{"id": j.id, "kind": j.kind, "status": j.status, "attempts": j.attempts,
        "created_at": j.created_at, "completed_at": j.completed_at, "result_count": j.result_count,
        "error_code": j.error_code} for j in jobs], "scope": "persisted_last_24h_hourly_buckets",
        "flush_interval_seconds": 30, "metrics": [{"method": m, "route": r, "status": s,
        "count": n, "average_ms": round(t/n, 2), "max_ms": round(x, 2)} for m,r,s,n,t,x in metrics]}


@router.post("/jobs/{kind}", status_code=202)
def request_job(kind: Literal["NEWS", "COUPONS", "LOCALS"], db: Session = Depends(get_db)):
    job = enqueue(db, kind, "manual:"+kind+":"+datetime.utcnow().strftime("%Y-%m-%dT%H:%M"))
    return {"job_id": job.id, "status": job.status, "message": "수집 작업을 접수했습니다."}
