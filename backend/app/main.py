from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from fastapi.staticfiles import StaticFiles # 👈 추가
import os # 👈 추가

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