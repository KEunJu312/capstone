from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from fastapi.staticfiles import StaticFiles # 👈 추가
import os # 👈 추가
# import requests

from app.database import Base, engine, get_db
from app.models import Region  # Region을 직접 import
from app.routers import auth, posts, volunteers, users, shop

# DB 테이블 생성
Base.metadata.create_all(bind=engine)

app = FastAPI(title="우리동네 ON API")

os.makedirs("uploads", exist_ok=True) # 사진을 저장할 폴더 자동 생성
app.mount("/uploads", StaticFiles(directory="uploads"), name="uploads") # 프론트에서 /uploads 경로로 사진 접근 허용

# 프론트엔드 연동 CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 라우터 연결
app.include_router(auth.router)
app.include_router(posts.router)
app.include_router(volunteers.router)
app.include_router(users.router)
app.include_router(shop.router)

@app.get("/")
def read_root():
    return {"message": "우리동네 ON 백엔드 서버가 정상 동작 중입니다!"}

# 지역 목록 조회 API (수정된 부분)
@app.get("/regions")
def get_regions(db: Session = Depends(get_db)):
    regions = db.query(Region).all()
    return [{"id": r.id, "name": r.name} for r in regions]

@app.get("/news")
def get_local_news(query: str = "용인시"):
    NAVER_CLIENT_ID = "nWzEp7Fg0lbXNXlzEilO"
    NAVER_CLIENT_SECRET = "MDne_wZaLo"
    
    # 네이버 뉴스 검색 API 주소 (정확도순 정렬, 3개만 가져오기)
    url = f"https://openapi.naver.com/v1/search/news.json?query={query}&display=3&sort=sim"
    
    headers = {
        "X-Naver-Client-Id": NAVER_CLIENT_ID,
        "X-Naver-Client-Secret": NAVER_CLIENT_SECRET
    }
    
    try:
        res = requests.get(url, headers=headers)
        res.raise_for_status()
        data = res.json()
        
        news_list = []
        for i, item in enumerate(data.get("items", [])):
            # 네이버 API는 검색어에 <b> 태그를 달아서 주므로 깔끔하게 제거
            clean_title = item["title"].replace("<b>", "").replace("</b>", "").replace("&quot;", "'")
            
            news_list.append({
                "id": i + 1,
                "title": clean_title,
                "link": item["link"], # 뉴스 클릭 시 이동할 원본 링크
                "date": item["pubDate"][5:16] # 날짜 포맷 자르기 (예: 12 Sep 10:30)
            })
        return news_list
    except Exception as e:
        print("뉴스 로딩 실패:", e)
        return []