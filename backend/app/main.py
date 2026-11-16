from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
import os
import asyncio

from app.database import Base, engine, get_db, SessionLocal
from app import models
from app.models import Region, PointLog
from app.routers import auth, posts, volunteers, users, shop, missions, regions, account, support, recovery
from zoneinfo import ZoneInfo

from contextlib import asynccontextmanager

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
    metrics_task = asyncio.create_task(app.state.metric_buffer.run())
    try:
        yield
    finally:
        metrics_task.cancel()
        try:
            await metrics_task
        except asyncio.CancelledError:
            pass


production = os.getenv("APP_ENV") == "production"
from app.http_security import validate_request_text
app = FastAPI(title="모여용 API", lifespan=lifespan,
              dependencies=[Depends(validate_request_text)],
              docs_url=None if production else "/docs",
              redoc_url=None if production else "/redoc",
              openapi_url=None if production else "/openapi.json")
from app.observability import install_observability, install_request_limits
install_request_limits(app)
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
    total_earned = db.query(func.sum(PointLog.amount)).filter(PointLog.amount > 0).scalar() or 0
    total_decay = 0
    current_dragon_point = total_earned

    return {
        "current_dragon_point": current_dragon_point,
        "total_earned_all_time": total_earned,
        "decay_penalty_applied": total_decay
    }


from app.routers import news, staff, operations, community, messages
for router in (news.router, staff.router, operations.router, community.router, messages.router):
    app.include_router(router)

# Outermost middleware counts security and CORS rejections as well as routed requests.
install_observability(app)

from app.api_docs import install_api_docs
install_api_docs(app)

# Production docs reuse the administrator session; the default public routes stay disabled.
if production:
    from app.protected_docs import install_protected_docs
    install_protected_docs(app)
