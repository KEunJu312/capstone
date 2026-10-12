from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from fastapi.staticfiles import StaticFiles # 👈 추가
import os # 👈 추가
import requests
import asyncio

from app.database import Base, engine, get_db, SessionLocal
from app.models import Region  # Region을 직접 import
from app.routers import auth, posts, volunteers, users, shop, missions
from app.routers.shop import sync_coupons_logic, sync_locals_logic
from zoneinfo import ZoneInfo

# main.py 상단에 임포트 추가
from contextlib import asynccontextmanager
from apscheduler.schedulers.background import BackgroundScheduler
from app.scheduler import process_expired_volunteers

from app.models import User, PointLog  
from sqlalchemy import func
from datetime import datetime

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
    
    # 서버 종료 시 스케줄러도 함께 종료
    scheduler.shutdown()

# DB 테이블 생성
Base.metadata.create_all(bind=engine)

app = FastAPI(title="우리동네 ON API", lifespan=lifespan)

# 🌟 2. uploads 폴더를 외부에서 읽을 수 있도록 개방
# 프론트엔드에서 /static/uploads/... 로 요청하면, 백엔드의 uploads/... 폴더를 보여주도록 연결합니다.
os.makedirs("uploads", exist_ok=True)
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads")

# 프론트엔드 연동 CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://32.237.53.49:3000",
        "http://32.237.53.49",
        "http://localhost",       # 🌟 [추가] 안드로이드 앱(Capacitor) 기본 출처
        "capacitor://localhost",  # 🌟 [추가] 혹시 모를 iOS 앱 대비용
        "http://10.0.2.2",        # 🌟 [추가] 에뮬레이터 내부 IP 출처
        "http://10.0.2.2:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 👇 백그라운드 자동 동기화 작업 (무한 루프)
async def periodic_sync_task():
    while True:
        # 서버가 켜질 때 즉시 1번 실행하고, 이후 1시간(3600초)마다 실행 (원하면 시간 수정 가능)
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
            
        await asyncio.sleep(3600)  # 3600초(1시간) 동안 대기


# 라우터 연결
app.include_router(auth.router)
app.include_router(posts.router)
app.include_router(volunteers.router)
app.include_router(users.router)
app.include_router(shop.router)
app.include_router(missions.router)

@app.get("/")
def read_root():
    return {"message": "우리동네 ON 백엔드 서버가 정상 동작 중입니다!"}

# 지역 목록 조회 API (수정된 부분)
@app.get("/regions")
def get_regions(db: Session = Depends(get_db)):
    regions = db.query(Region).all()
    return [{"id": r.id, "name": r.name} for r in regions]


@app.get("/community/dragon-status")
def get_community_dragon_status(db: Session = Depends(get_db)):
    # 테스트를 위해 시작일을 오늘(2026-10-07)로 설정해서 패널티 최소화
    PROJECT_START_DATE = datetime(2026, 10, 7) 
    DAILY_DECAY_RATE = 200 # 하루 감소 패널티

    # 🌟 [수정 완료] PointLog에서 '획득한 포인트(amount가 0보다 큰 값)'만 합산하도록 변경
    total_earned = db.query(func.sum(PointLog.amount)).filter(PointLog.amount > 0).scalar() or 0

    # 경과일 수 계산 및 감쇠량 처리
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
    NAVER_CLIENT_ID = os.getenv("NAVER_CLIENT_ID")
    NAVER_CLIENT_SECRET = os.getenv("NAVER_CLIENT_SECRET")

    # 🌟 수정 포인트 1: API 키가 누락되었을 때 서버가 뻗지 않도록 안전장치 추가
    if not NAVER_CLIENT_ID or not NAVER_CLIENT_SECRET:
        print("❌ 네이버 API 키가 설정되지 않았습니다.")
        return []
    
    # 네이버 뉴스 검색 API 주소
    url = "https://openapi.naver.com/v1/search/news.json"
    
    # 🌟 수정 포인트 2: f-string 대신 params를 써야 "용인시 뉴스"의 띄어쓰기가 안전하게 변환됩니다.
    params = {
        "query": query,
        "display": 3,
        "sort": "sim"
    }
    
    headers = {
        "X-Naver-Client-Id": NAVER_CLIENT_ID,
        "X-Naver-Client-Secret": NAVER_CLIENT_SECRET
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
