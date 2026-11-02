"""Optional UTC publish time for daily mission reservations."""
from alembic import op
import sqlalchemy as sa
revision = "n114_mission_schedule"
down_revision = "m013_identity_method"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("daily_missions", sa.Column("scheduled_publish_at", sa.DateTime(), nullable=True))


def downgrade():
    op.drop_column("daily_missions", "scheduled_publish_at")
