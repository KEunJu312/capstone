"""Persist shared review versions and evidence-based follow-up records."""
from alembic import op
import sqlalchemy as sa

revision = "q117_issue_followthrough"
down_revision = "p116_security_windows"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("issue_review_versions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("editor_role", sa.String(20), nullable=False),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("post_id", "revision", name="uq_issue_review_revision"))
    op.create_index("ix_issue_review_versions_post_id", "issue_review_versions", ["post_id"])
    op.create_table("issue_outcomes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("result", sa.String(20), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("before", sa.Text(), nullable=False),
        sa.Column("after", sa.Text(), nullable=False),
        sa.Column("observed_on", sa.Date(), nullable=False),
        sa.Column("next_check_on", sa.Date()),
        sa.Column("created_at", sa.DateTime(), nullable=False))
    op.create_index("ix_issue_outcomes_post_id", "issue_outcomes", ["post_id"])
    op.create_table("issue_outcome_checks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("outcome_id", sa.Integer(), sa.ForeignKey("issue_outcomes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("result", sa.String(20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("observed_on", sa.Date(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("outcome_id", "user_id", name="uq_issue_outcome_checker"))
    op.create_index("ix_issue_outcome_checks_outcome_id", "issue_outcome_checks", ["outcome_id"])


def downgrade():
    op.drop_table("issue_outcome_checks")
    op.drop_table("issue_outcomes")
    op.drop_table("issue_review_versions")
