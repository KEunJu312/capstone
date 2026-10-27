"""Enforce one mission per date; duplicates require manual resolution before upgrade."""
from alembic import op
import sqlalchemy as sa

revision = "j710_mission_date_unique"
down_revision = "i609_merge_account_priority"
branch_labels = None
depends_on = None


def upgrade():
    duplicates = op.get_bind().execute(sa.text(
        "SELECT 1 FROM daily_missions GROUP BY mission_date HAVING count(*) > 1 LIMIT 1"
    )).first()
    if duplicates:
        raise RuntimeError("Resolve duplicate mission dates before migration; no records were deleted.")
    op.create_unique_constraint("uq_daily_mission_date", "daily_missions", ["mission_date"])


def downgrade():
    op.drop_constraint("uq_daily_mission_date", "daily_missions", type_="unique")
