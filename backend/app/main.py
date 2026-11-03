from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
import os
import asyncio

from app.database import Base, engine, get_db, SessionLocal
from app import models
from app.models import Region, PointLog
from app.routers import auth, posts, volunteers, users, shop, missions, regions, account, support, recovery
from app.routers.shop import sync_coupons_logic, sync_locals_logic
from zoneinfo import ZoneInfo

from contextlib import asynccontextmanager
from apscheduler.schedulers.background import BackgroundScheduler
from app.scheduler import process_expired_volunteers

from sqlalchemy import func, text
from datetime import datetime, timedelta

# Schema changes are explicit deployment operations (alembic upgrade head).
# Development-only bootstrap is opt-in and never runs in production.
if os.getenv("DB_AUTO_CREATE") == "1":
    if os.getenv("APP_ENV") == "production":
        raise RuntimeError("DB_AUTO_CREATE is forbidden in production")
    Base.metadata.create_all(bind=engine)


# 수명 주기(Lifespan)를 이용해 서버 시작 시 스케줄러 실행
@asynccontextmanager
async def lifespan(app: FastAPI):
    from app.runtime_permissions import verify_production_database
    verify_production_database(engine)
    scheduler = BackgroundScheduler(timezone=ZoneInfo("Asia/Seoul"))
    # 매일 밤 00시 00분에 process_expired_volunteers 함수 실행
    scheduler.add_job(process_expired_volunteers, 'cron', hour=0, minute=0)
    from app.services.mission_schedule import scheduled_publish_missions
    scheduler.add_job(scheduled_publish_missions, 'cron', minute='*', second=0,
                      id='daily_missions', max_instances=1, coalesce=True, misfire_grace_time=60)
    scheduler.add_job(scheduled_publish_missions, 'date', id='daily_missions_startup')
    from app.services.news import scheduled_collect_news
    scheduler.add_job(scheduled_collect_news, 'cron', hour=8, minute=0,
                      id="daily_news", max_instances=1, coalesce=True, misfire_grace_time=3600)
    if datetime.now(ZoneInfo("Asia/Seoul")).hour >= 8:
        scheduler.add_job(scheduled_collect_news, 'date', id='news_catchup')
    from app.services.withdrawals import scheduled_refresh_report
    scheduler.add_job(scheduled_refresh_report, "cron", hour=0, minute=10, id="withdrawal_retention")
    scheduler.add_job(scheduled_refresh_report, "date", id="withdrawal_retention_startup")
    scheduler.start()
    import logging
    logging.getLogger("app.scheduler").info("scheduler_started timezone=Asia/Seoul news_hour=8")

    sync_task = asyncio.create_task(periodic_sync_task()) if os.getenv("CATALOG_SYNC_ENABLED") == "1" else None

    yield

    if sync_task:
        sync_task.cancel()
        try:
            await sync_task
        except asyncio.CancelledError:
            pass
    scheduler.shutdown()


production = os.getenv("APP_ENV") == "production"
app = FastAPI(title="모여용 API", lifespan=lifespan,
              docs_url=None if production else "/docs",
              redoc_url=None if production else "/redoc",
              openapi_url=None if production else "/openapi.json")
from app.observability import install_observability
install_observability(app)
from app.http_security import SecurityBoundary
from app.browser_session import BrowserSessionMiddleware
app.add_middleware(BrowserSessionMiddleware)
app.add_middleware(SecurityBoundary)
if production:
    from urllib.parse import urlsplit
    from starlette.middleware.trustedhost import TrustedHostMiddleware
    hosts = {"localhost", "127.0.0.1"}
    for setting in ("FRONTEND_URL", "BACKEND_PUBLIC_URL"):
        host = urlsplit(os.getenv(setting, "")).hostname
        if host:
            hosts.add(host)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=sorted(hosts))

# uploads 폴더를 외부에서 읽을 수 있도록 개방
os.makedirs("uploads", exist_ok=True)
from app.routers import media
app.include_router(media.router)

# 프론트엔드 연동 CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=([os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/"),
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3101",
        "http://32.237.53.49:3000",
        "http://32.237.53.49",
        "http://localhost",
        "capacitor://localhost",
        "http://10.0.2.2",
        "http://10.0.2.2:3000",
    ] if os.getenv("APP_ENV") != "production" else [os.environ["FRONTEND_URL"].rstrip("/")]),
    expose_headers=["X-Request-ID"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def sync_catalog_once():
    import logging
    with SessionLocal() as db:
        try:
            sync_coupons_logic(db)
            sync_locals_logic(db)
        except Exception as exc:
            db.rollback()
            logging.getLogger('app.catalog').error('catalog_sync_failed error_type=%s', type(exc).__name__)


# 백그라운드 자동 동기화 작업 (무한 루프)
async def periodic_sync_task():
    while True:
        await asyncio.to_thread(sync_catalog_once)
        await asyncio.sleep(3600)


@app.get('/health/live')
def live():
    return {'status': 'ok'}


@app.get('/health/ready')
def ready(db: Session = Depends(get_db)):
    from fastapi import HTTPException
    try:
        db.execute(text('SELECT 1'))
    except Exception:
        raise HTTPException(503, '데이터베이스 연결을 확인해 주세요.') from None
    return {'status': 'ready'}


# 라우터 연결
app.include_router(auth.router)
app.include_router(posts.router)
from app.routers import issue_workspace
app.include_router(issue_workspace.router)
app.include_router(volunteers.router)
app.include_router(users.router)
app.include_router(shop.router)
app.include_router(missions.router)
app.include_router(regions.router)
app.include_router(account.router)
app.include_router(recovery.router)
app.include_router(support.router)


@app.get("/")
def read_root():
    return {"message": "모여용 백엔드 서버가 정상 동작 중입니다!"}


@app.get("/regions")
def get_regions(db: Session = Depends(get_db)):
    regions = db.query(Region).all()
    return [{"id": r.id, "name": r.name} for r in regions]


@app.get("/community/dragon-status")
def get_community_dragon_status(db: Session = Depends(get_db)):
    PROJECT_START_DATE = datetime(2026, 10, 7) 
    DAILY_DECAY_RATE = 200

    total_earned = db.query(func.sum(PointLog.amount)).filter(PointLog.amount > 0).scalar() or 0

    days_passed = max(0, (datetime.utcnow() - PROJECT_START_DATE).days)
    total_decay = days_passed * DAILY_DECAY_RATE
    
    current_dragon_point = max(0, total_earned - total_decay)

    return {
        "current_dragon_point": current_dragon_point,
        "total_earned_all_time": total_earned,
        "decay_penalty_applied": total_decay
    }


@app.get("/news")
def get_local_news(query: str = "용인시", db: Session = Depends(get_db)):
    from app.services.news import read_news
    return read_news(db, query)


from app.api_docs import install_api_docs
install_api_docs(app)

# Production docs reuse the administrator session; the default public routes stay disabled.
if production:
    from app.protected_docs import install_protected_docs
    install_protected_docs(app)
