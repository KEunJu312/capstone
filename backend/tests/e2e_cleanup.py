import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url


emails = [
    value
    for value in os.environ.get("E2E_TEST_EMAILS", os.environ.get("E2E_TEST_EMAIL", "")).split(",")
    if value
]
if not emails or any(
    not email.startswith("e2e-") or not email.endswith("@example.test")
    for email in emails
):
    raise SystemExit("Refusing cleanup without uniquely scoped E2E test accounts.")

database_url = os.environ["DATABASE_URL"]
if make_url(database_url).database != "ourtown":
    raise SystemExit("E2E cleanup is restricted to the existing ourtown database.")

engine = create_engine(database_url, pool_pre_ping=True)
backend_root = Path(__file__).resolve().parents[1]
uploaded_files = set()

with engine.begin() as connection:
    user_ids = [
        row[0]
        for row in connection.exec_driver_sql(
            "SELECT id FROM users WHERE email = ANY(%s)", (emails,)
        )
    ]
    mission_title = os.environ.get("E2E_MISSION_TITLE")
    product_name = os.environ.get("E2E_VIDEO_PRODUCT_NAME")

    if user_ids:
        user_ids = list(set(user_ids))
        post_ids = [
            row[0]
            for row in connection.exec_driver_sql(
                "SELECT id FROM posts WHERE user_id = ANY(%s)", (user_ids,)
            )
        ]
        volunteer_ids = [
            row[0]
            for row in connection.exec_driver_sql(
                "SELECT id FROM volunteers WHERE user_id = ANY(%s)", (user_ids,)
            )
        ]
        mission_ids = []
        if mission_title:
            mission_ids = [
                row[0]
                for row in connection.exec_driver_sql(
                    "SELECT id FROM daily_missions WHERE title = %s", (mission_title,)
                )
            ]

        for row in connection.exec_driver_sql(
            "SELECT photo_url FROM mission_verifications "
            "WHERE user_id = ANY(%s) OR reviewed_by = ANY(%s) OR mission_id = ANY(%s)",
            (user_ids, user_ids, mission_ids or [0]),
        ):
            uploaded_files.add(row[0])
        for row in connection.exec_driver_sql(
            "SELECT image_url FROM volunteer_certifications "
            "WHERE user_id = ANY(%s) OR volunteer_id = ANY(%s)",
            (user_ids, volunteer_ids or [0]),
        ):
            uploaded_files.add(row[0])

        if post_ids:
            connection.exec_driver_sql(
                "DELETE FROM issue_histories WHERE post_id = ANY(%s)", (post_ids,)
            )
            connection.exec_driver_sql(
                "DELETE FROM issue_follows WHERE post_id = ANY(%s) OR user_id = ANY(%s)",
                (post_ids, user_ids),
            )
            connection.exec_driver_sql(
                "DELETE FROM post_likes WHERE post_id = ANY(%s) OR user_id = ANY(%s)",
                (post_ids, user_ids),
            )
            connection.exec_driver_sql(
                "DELETE FROM comments WHERE post_id = ANY(%s) OR user_id = ANY(%s)",
                (post_ids, user_ids),
            )
        connection.exec_driver_sql(
            "DELETE FROM reports WHERE post_id = ANY(%s) OR user_id = ANY(%s)",
            (post_ids or [0], user_ids),
        )
        connection.exec_driver_sql(
            "DELETE FROM notifications WHERE user_id = ANY(%s)", (user_ids,)
        )
        connection.exec_driver_sql(
            "DELETE FROM mission_verifications "
            "WHERE user_id = ANY(%s) OR reviewed_by = ANY(%s) OR mission_id = ANY(%s)",
            (user_ids, user_ids, mission_ids or [0]),
        )
        connection.exec_driver_sql(
            "DELETE FROM volunteer_certifications "
            "WHERE user_id = ANY(%s) OR volunteer_id = ANY(%s)",
            (user_ids, volunteer_ids or [0]),
        )
        connection.exec_driver_sql(
            "DELETE FROM volunteer_applications "
            "WHERE user_id = ANY(%s) OR volunteer_id = ANY(%s)",
            (user_ids, volunteer_ids or [0]),
        )
        connection.exec_driver_sql(
            "DELETE FROM point_histories WHERE user_id = ANY(%s)", (user_ids,)
        )
        connection.exec_driver_sql(
            "DELETE FROM point_logs WHERE user_id = ANY(%s)", (user_ids,)
        )
        connection.exec_driver_sql(
            "DELETE FROM purchases WHERE user_id = ANY(%s)", (user_ids,)
        )
        if post_ids:
            connection.exec_driver_sql("DELETE FROM posts WHERE id = ANY(%s)", (post_ids,))
        if volunteer_ids:
            connection.exec_driver_sql(
                "DELETE FROM volunteers WHERE id = ANY(%s)", (volunteer_ids,)
            )
        if mission_ids:
            connection.exec_driver_sql(
                "DELETE FROM daily_missions WHERE id = ANY(%s)", (mission_ids,)
            )
        connection.exec_driver_sql("DELETE FROM users WHERE id = ANY(%s)", (user_ids,))

    if product_name:
        connection.exec_driver_sql(
            "DELETE FROM products WHERE name = %s "
            "AND category = 'MANUAL_COUPON' "
            "AND description = '이번 발표 영상에서만 사용하는 시연 상품입니다.'",
            (product_name,),
        )

for file_url in uploaded_files:
    if not file_url:
        continue
    normalized = file_url.removeprefix("/static/").removeprefix("/")
    target = (backend_root / normalized).resolve()
    upload_root = (backend_root / "uploads").resolve()
    if target != upload_root and upload_root in target.parents and target.is_file():
        target.unlink()

print(f"Cleaned only {len(emails)} uniquely tagged E2E accounts and their test records.")
