"""Run pytest in a disposable PostgreSQL schema without changing development tables."""
import os
from pathlib import Path
import sys
import uuid

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "backend"))
for key, value in dotenv_values(root / "backend/.env").items():
    if value is not None:
        os.environ.setdefault(key, value)
url = make_url(os.environ["DATABASE_URL"])
if url.get_backend_name() != "postgresql" or url.database != "ourtown":
    raise RuntimeError("Only the local ourtown test database is supported")
if url.host == "db":
    url = url.set(host="127.0.0.1", port=5432)
if url.host not in ("127.0.0.1", "localhost"):
    raise RuntimeError("Refusing to run tests against a remote database")
schema = "feedback_test_" + uuid.uuid4().hex
admin_engine = create_engine(url, connect_args={"connect_timeout": 5})
with admin_engine.begin() as connection:
    connection.execute(text(f'CREATE SCHEMA "{schema}"'))
try:
    scoped_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
    os.environ["DATABASE_URL"] = scoped_url.render_as_string(hide_password=False)
    os.environ["DB_AUTO_CREATE"] = "0"
    from app.database import Base, engine
    from app import models
    Base.metadata.create_all(engine)
    import pytest
    code = pytest.main(sys.argv[1:] or [str(root / "backend/tests"), "-q",
        "--ignore=" + str(root / "backend/tests/test_api_smoke.py"),
        "--ignore=" + str(root / "backend/tests/test_issue_regressions.py")])
finally:
    with admin_engine.begin() as connection:
        connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
    admin_engine.dispose()
sys.exit(code)
