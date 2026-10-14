import os
import sys
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models import Product, Region, User
from app.security import hash_password


database_url = os.environ["DATABASE_URL"]
if make_url(database_url).database != "ourtown":
    raise SystemExit("Presentation E2E setup is restricted to the existing ourtown database.")

emails = {
    "admin": os.environ["E2E_ADMIN_EMAIL"],
    "reviewer": os.environ["E2E_REVIEW_EMAIL"],
    "resident": os.environ["E2E_RESIDENT_EMAIL"],
}
if any(not email.startswith("e2e-") or not email.endswith("@example.test") for email in emails.values()):
    raise SystemExit("Refusing to create presentation accounts without run-scoped E2E emails.")

password = "Presentation-demo-2026!"
run_id = os.environ["E2E_VIDEO_RUN_ID"]
engine = create_engine(database_url, pool_pre_ping=True)

with Session(engine) as session, session.begin():
    if session.query(Region).count() == 0:
        raise SystemExit("Cannot create presentation accounts because the database has no regions.")

    region = session.query(Region).order_by(Region.id).first()
    for role, email in emails.items():
        if session.query(User).filter_by(email=email).first():
            raise SystemExit(f"Refusing to reuse an existing E2E account: {email}")
        session.add(
            User(
                email=email,
                password=hash_password(password),
                region_id=region.id,
                nickname=f"시연 {role} {run_id[:6]}",
                is_admin=role == "admin",
                total_point=0,
            )
        )

    session.add(
        Product(
            name=f"시연 모바일 쿠폰 {run_id[:8]}",
            description="이번 발표 영상에서만 사용하는 시연 상품입니다.",
            price=100,
            category="MANUAL_COUPON",
            is_active=True,
        )
    )

print("Created three run-scoped presentation accounts and one temporary coupon.")
