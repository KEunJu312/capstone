"""Keep existing fixed rewards; record time-based approvals for new activities."""
from alembic import op
import sqlalchemy as sa

revision = "y125_activity_time_rewards"
down_revision = "x124_certification_deadlines"
branch_labels = None
depends_on = None


def upgrade():
    for column in [
        sa.Column("reward_policy", sa.String(16), nullable=False, server_default="LEGACY"),
        sa.Column("expected_minutes", sa.Integer(), nullable=True),
        sa.Column("reward_budget", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("reward_spent", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("reward_review_note", sa.String(500), nullable=True),
        sa.Column("reward_approved_at", sa.DateTime(), nullable=True),
        sa.Column("reward_approved_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
    ]:
        op.add_column("volunteers", column)
    for column in [
        sa.Column("activity_started_at", sa.DateTime(), nullable=True),
        sa.Column("activity_ended_at", sa.DateTime(), nullable=True),
        sa.Column("break_minutes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("awarded_points", sa.Integer(), nullable=True),
    ]:
        op.add_column("volunteer_certifications", column)
    op.create_index("ix_certification_user_time", "volunteer_certifications", ["user_id", "activity_started_at", "activity_ended_at"])


def downgrade():
    op.drop_index("ix_certification_user_time", table_name="volunteer_certifications")
    for name in ["awarded_points", "break_minutes", "activity_ended_at", "activity_started_at"]:
        op.drop_column("volunteer_certifications", name)
    for name in ["reward_approved_by", "reward_approved_at", "reward_review_note", "reward_spent", "reward_budget", "expected_minutes", "reward_policy"]:
        op.drop_column("volunteers", name)
