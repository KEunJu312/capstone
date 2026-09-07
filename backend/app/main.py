from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import Base, engine
import app.models  # 정의한 모델들을 반드시 import해야 테이블이 자동 생성됩니다.
from app.routers import auth, posts  # 라우터, posts import

# DB에 테이블 생성
Base.metadata.create_all(bind=engine)

app = FastAPI(title="우리동네 ON API")

# 프론트엔드 연동용 CORS 설정
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 라우터 연결
app.include_router(auth.router)
app.include_router(posts.router)  # 라우터 등록

@app.get("/")
def read_root():
    return {"message": "우리동네 ON 백엔드 서버가 정상 동작 중입니다!"}