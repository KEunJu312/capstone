"""Record review time and a fixed seven-day resubmission window."""
from datetime import datetime, timedelta, timezone
from alembic import op
import sqlalchemy as sa

revision = "x124_certification_deadlines"
down_revision = "w123_certification_revision"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("volunteer_certifications", sa.Column("reviewed_at", sa.DateTime(), nullable=True))
    op.add_column("volunteer_certifications", sa.Column("resubmission_deadline", sa.DateTime(), nullable=True))
    # Old rejections did not record a review time; grant a single rollout grace period.
    deadline = datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=7)
    op.get_bind().execute(sa.text("UPDATE volunteer_certifications SET resubmission_deadline=:deadline WHERE status='REJECTED'"), {"deadline": deadline})


def downgrade():
    op.drop_column("volunteer_certifications", "resubmission_deadline")
    op.drop_column("volunteer_certifications", "reviewed_at")
