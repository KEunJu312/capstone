"""Run the API against the locally published PostgreSQL port."""
import os
import socket
from pathlib import Path

import uvicorn
from dotenv import load_dotenv
from sqlalchemy.engine import make_url


if __name__ == "__main__":
    with socket.socket() as probe:
        if os.name == "nt":
            probe.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            probe.bind(("127.0.0.1", 8000))
        except OSError:
            raise SystemExit("8000 포트가 이미 사용 중입니다. 기존 백엔드를 종료한 뒤 다시 실행해 주세요.") from None
    os.chdir(Path(__file__).resolve().parent)
    load_dotenv(".env")
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise SystemExit("DATABASE_URL is required in backend/.env")
    url = make_url(database_url)
    if url.host == "db":
        url = url.set(host="127.0.0.1")
    os.environ["DATABASE_URL"] = url.render_as_string(hide_password=False)
    os.environ["FRONTEND_URL"] = "http://localhost:3000"
    for provider in ("KAKAO", "NAVER"):
        os.environ[f"{provider}_REDIRECT_URI"] = f"http://localhost:8000/auth/{provider.lower()}/callback"
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)
