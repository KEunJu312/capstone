"""Idempotent additions for existing local/Docker databases; never stamps history."""
import importlib.util
import sys
from pathlib import Path

from dotenv import load_dotenv

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root))
load_dotenv(root / ".env")
from app.database import Base, engine
import app.models
from alembic.migration import MigrationContext
from alembic.operations import Operations


def main():
    with engine.begin() as connection:
        Base.metadata.create_all(connection)
        with Operations.context(MigrationContext.configure(connection)):
            for name in ("d104_activity_place.py", "e205_account_support.py", "f306_post_image.py", "g407_profile_photo.py", "h508_account_verification.py", "k811_withdrawal_ledger.py"):
                spec = importlib.util.spec_from_file_location("schema_step", root / "alembic" / "versions" / name)
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                module.upgrade()
    print("Account/support schema is ready; existing data retained.")


if __name__ == "__main__":
    main()
