from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from fastapi.staticfiles import StaticFiles
import os
import requests
import asyncio

from app.database import Base, engine, get_db, SessionLocal
from app import models
from app.models import Region, User, PointLog
from app.routers import auth, posts, volunteers, users, shop, missions
from app.routers.auth import get_current_user
from app.routers.shop import sync_coupons_logic, sync_locals_logic
from zoneinfo import ZoneInfo

from contextlib import asynccontextmanager
from apscheduler.schedulers.background import BackgroundScheduler
from app.scheduler import process_expired_volunteers

from sqlalchemy import func, text
from datetime import datetime, timedelta
from pydantic import BaseModel

# 1. DB 테이블 생성
Base.metadata.create_all(bind=engine)

# 2. 서버 시작 시 DB에 nickname_updated_at 컬럼 자동 확인 및 추가 (500 에러 방지)
with engine.connect() as conn:
    try:
        conn.execute(text("ALTER TABLE users ADD COLUMN IF NOT EXISTS nickname_updated_at TIMESTAMP NULL;"))
        conn.commit()
    except Exception as e:
        print("DB 컬럼 자동 확인:", e)


# 수명 주기(Lifespan)를 이용해 서버 시작 시 스케줄러 실행
@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler = BackgroundScheduler(timezone=ZoneInfo("Asia/Seoul"))
    # 매일 밤 00시 00분에 process_expired_volunteers 함수 실행
    scheduler.add_job(process_expired_volunteers, 'cron', hour=0, minute=0)
    scheduler.start()
    print("⏰ 자정 포인트 일괄 지급 스케줄러 시작됨")

    sync_task = asyncio.create_task(periodic_sync_task())

    yield

    sync_task.cancel()
    scheduler.shutdown()


app = FastAPI(title="모여용 API", lifespan=lifespan)

# uploads 폴더를 외부에서 읽을 수 있도록 개방
os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

# 프론트엔드 연동 CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3101",
        "http://32.237.53.49:3000",
        "http://32.237.53.49",
        "http://localhost",
        "capacitor://localhost",
        "http://10.0.2.2",
        "http://10.0.2.2:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# 백그라운드 자동 동기화 작업 (무한 루프)
async def periodic_sync_task():
    while True:
        db = SessionLocal()
        try:
            print("🔄 [System] 외부 API 자동 동기화를 시작합니다...")
            c_count = sync_coupons_logic(db)
            l_count = sync_locals_logic(db)
            print(f"✅ [System] 동기화 완료: 새 쿠폰 {c_count}개, 새 특산물 {l_count}개 추가됨")
        except Exception as e:
            print(f"❌ [System] 자동 동기화 에러: {e}")
        finally:
            db.close()
            
        await asyncio.sleep(3600)


# 라우터 연결
app.include_router(auth.router)
app.include_router(posts.router)
app.include_router(volunteers.router)
app.include_router(users.router)
app.include_router(shop.router)
app.include_router(missions.router)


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
def get_local_news(query: str = "용인시"):
    NAVER_NEWS_CLIENT_ID = os.getenv("NAVER_NEWS_CLIENT_ID")
    NAVER_NEWS_CLIENT_SECRET = os.getenv("NAVER_NEWS_CLIENT_SECRET")

    if not NAVER_NEWS_CLIENT_ID or not NAVER_NEWS_CLIENT_SECRET:
        print("❌ 네이버 뉴스 API 키가 설정되지 않았습니다.")
        return []
    
    url = "https://openapi.naver.com/v1/search/news.json"
    params = {
        "query": query,
        "display": 3,
        "sort": "sim"
    }
    headers = {
        "X-Naver-Client-Id": NAVER_NEWS_CLIENT_ID,
        "X-Naver-Client-Secret": NAVER_NEWS_CLIENT_SECRET
    }
    
    try:
        res = requests.get(url, headers=headers, params=params)
        res.raise_for_status()
        data = res.json()
        
        news_list = []
        for i, item in enumerate(data.get("items", [])):
            clean_title = item["title"].replace("<b>", "").replace("</b>", "").replace("&quot;", "'")
            
            news_list.append({
                "id": i + 1,
                "title": clean_title,
                "link": item["link"],
                "date": item["pubDate"][5:16]
            })
        return news_list
    except Exception as e:
        print("뉴스 로딩 실패:", e)
        return []


class NicknameUpdateRequest(BaseModel):
    nickname: str


@app.patch("/users/me/nickname")
def update_my_nickname(
    payload: NicknameUpdateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    new_nickname = payload.nickname.strip()
    if len(new_nickname) < 2 or len(new_nickname) > 15:
        raise HTTPException(status_code=400, detail="닉네임은 2자 이상 15자 이하로 입력해 주세요.")

    if new_nickname == current_user.nickname:
        raise HTTPException(status_code=400, detail="현재 사용 중인 닉네임과 동일합니다.")

    existing = db.query(models.User).filter(
        models.User.nickname == new_nickname,
        models.User.id != current_user.id
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="이미 사용 중인 닉네임입니다.")

    now = datetime.utcnow()
    if current_user.nickname_updated_at:
        next_available_date = current_user.nickname_updated_at + timedelta(days=30)
        if now < next_available_date:
            remaining = next_available_date - now
            remaining_days = remaining.days + (1 if remaining.seconds > 0 else 0)
            raise HTTPException(
                status_code=400,
                detail=f"닉네임은 30일마다 변경할 수 있습니다. (다음 변경까지 {remaining_days}일 남음)"
            )

    current_user.nickname = new_nickname
    current_user.nickname_updated_at = now
    db.commit()
    db.refresh(current_user)

    return {
        "message": "닉네임이 성공적으로 변경되었습니다!",
        "nickname": current_user.nickname,
        "nickname_updated_at": current_user.nickname_updated_at
    }


@app.delete("/users/me")
def withdraw_my_account(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    user_id = current_user.id

    # 외래키(ForeignKey) 에러 방지를 위해 연관 데이터 먼저 정리
    db.query(models.MissionVerification).filter(
        models.MissionVerification.reviewed_by == user_id
    ).update({"reviewed_by": None}, synchronize_session=False)

    db.query(models.MissionVerification).filter(models.MissionVerification.user_id == user_id).delete(synchronize_session=False)
    db.query(models.Purchase).filter(models.Purchase.user_id == user_id).delete(synchronize_session=False)
    db.query(models.Notification).filter(models.Notification.user_id == user_id).delete(synchronize_session=False)
    db.query(models.Report).filter(models.Report.user_id == user_id).delete(synchronize_session=False)
    db.query(models.IssueFollow).filter(models.IssueFollow.user_id == user_id).delete(synchronize_session=False)

    # 마스코트 포인트 로그는 마을 에너지를 유지하기 위해 user_id만 NULL 처리
    db.query(models.PointLog).filter(models.PointLog.user_id == user_id).update(
        {"user_id": None}, synchronize_session=False
    )

    db.delete(current_user)
    db.commit()

    return {"message": "회원 탈퇴가 완료되었습니다. 그동안 이용해 주셔서 감사합니다."}