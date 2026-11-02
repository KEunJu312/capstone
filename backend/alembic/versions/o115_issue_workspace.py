"""Structured issues and resident contributions; existing posts remain unchanged."""
from alembic import op
import sqlalchemy as sa

revision = "o115_issue_workspace"
down_revision = "n114_mission_schedule"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("issue_briefs",
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("location", sa.String(200), nullable=False),
        sa.Column("observed_on", sa.Date(), nullable=False),
        sa.Column("affected", sa.Text(), nullable=False),
        sa.Column("desired_change", sa.Text(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False))
    op.create_table("issue_contributions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("observed_on", sa.Date(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("post_id", "user_id", "kind", name="uq_issue_contribution_account_kind"))
    op.create_index("ix_issue_contributions_post_id", "issue_contributions", ["post_id"])


def downgrade():
    op.drop_table("issue_contributions")
    op.drop_table("issue_briefs")
