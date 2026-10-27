import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import declarative_base, sessionmaker

# .env 파일의 환경변수를 불러옵니다.
load_dotenv()

DATABASE_URL = make_url(os.environ["DATABASE_URL"])
# Compose 서비스명은 컨테이너 안에서만 해석된다.
if DATABASE_URL.host == "db" and not Path("/.dockerenv").exists():
    DATABASE_URL = DATABASE_URL.set(host="127.0.0.1")

# DB와 연결하는 엔진과 세션을 생성합니다.
engine = create_engine(DATABASE_URL, pool_pre_ping=True,
    **({"connect_args": {"connect_timeout": 5}} if DATABASE_URL.drivername.startswith("postgresql") else {}))
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

# API에서 DB에 접근할 때 사용할 의존성(Dependency) 함수
def get_db():
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
