"""Delegated roles, regional interests and durable background operations."""
from alembic import op
import sqlalchemy as sa

revision = "r118_service_completion"
down_revision = "q117_issue_followthrough"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("staff_role", sa.String(20), nullable=False, server_default="RESIDENT"))
    op.add_column("users", sa.Column("interests", sa.JSON(), nullable=False, server_default="[]"))
    op.add_column("users", sa.Column("analytics_opt_in", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_check_constraint("ck_users_staff_role", "users", "staff_role IN ('RESIDENT','MODERATOR','COORDINATOR','SUPPORT','ANALYST','SHOP_MANAGER')")
    op.add_column("issue_briefs", sa.Column("success_criterion", sa.Text(), nullable=False, server_default=""))
    op.add_column("issue_outcomes", sa.Column("volunteer_id", sa.Integer(), sa.ForeignKey("volunteers.id", ondelete="SET NULL")))
    op.add_column("issue_outcomes", sa.Column("evidence_url", sa.String(2000)))
    for column in (sa.Column("review_status", sa.String(20)), sa.Column("review_note", sa.Text()),
                   sa.Column("reviewed_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
                   sa.Column("reviewed_at", sa.DateTime())):
        op.add_column("issue_outcome_checks", column)
    op.add_column("notifications", sa.Column("dedupe_key", sa.String(160)))
    op.create_unique_constraint("uq_notifications_dedupe_key", "notifications", ["dedupe_key"])
    op.add_column("issue_follows", sa.Column("reminder_opt_in", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table("news_feedback",
        sa.Column("article_id", sa.Integer(), sa.ForeignKey("news_articles.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("region_id", sa.Integer(), sa.ForeignKey("regions.id"), nullable=False),
        sa.Column("reaction", sa.String(20), nullable=False),
        sa.Column("analytics_allowed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("reaction IN ('INTERESTED','LESS')", name="ck_news_feedback_reaction"))
    op.create_index("ix_news_feedback_region_updated", "news_feedback", ["region_id", "updated_at"])
    op.create_index("ix_news_feedback_user", "news_feedback", ["user_id"])
    op.create_table("role_audits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("target_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("previous_role", sa.String(20), nullable=False),
        sa.Column("new_role", sa.String(20), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False))
    op.create_index("ix_role_audits_created_at", "role_audits", ["created_at"])
    op.create_table("pipeline_jobs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("kind", sa.String(30), nullable=False),
        sa.Column("job_key", sa.String(100), nullable=False, unique=True),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("requested_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("available_at", sa.DateTime(), nullable=False),
        sa.Column("locked_until", sa.DateTime()),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("completed_at", sa.DateTime()),
        sa.Column("result_count", sa.Integer(), nullable=False),
        sa.Column("error_code", sa.String(80)),
        sa.CheckConstraint("status IN ('PENDING','RUNNING','SUCCEEDED','FAILED')", name="ck_pipeline_status"))
    op.create_index("ix_pipeline_ready", "pipeline_jobs", ["status", "available_at"])
    op.create_table("api_metrics",
        sa.Column("hour", sa.DateTime(), primary_key=True),
        sa.Column("method", sa.String(10), primary_key=True),
        sa.Column("route", sa.String(200), primary_key=True),
        sa.Column("status", sa.Integer(), primary_key=True),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("total_ms", sa.Float(), nullable=False),
        sa.Column("max_ms", sa.Float(), nullable=False))
    op.create_table("issue_submissions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("post_id", sa.Integer(), sa.ForeignKey("posts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("stage", sa.String(20), nullable=False),
        sa.Column("agency", sa.String(100), nullable=False),
        sa.Column("recorded_on", sa.Date(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("stage IN ('SUBMITTED','RESPONDED','FOLLOW_UP')", name="ck_submission_stage"))
    op.create_index("ix_issue_submissions_post_id", "issue_submissions", ["post_id"])
    for table in ("issue_review_versions", "issue_outcomes", "issue_outcome_checks", "issue_submissions"):
        op.create_index(f"ix_{table}_user_id", table, ["user_id"])
    op.create_index("ix_news_articles_query_published_at_id", "news_articles", ["query", "published_at", "id"])


def downgrade():
    for table in ("issue_review_versions", "issue_outcomes", "issue_outcome_checks"):
        op.drop_index(f"ix_{table}_user_id", table_name=table)
    op.drop_index("ix_news_articles_query_published_at_id", table_name="news_articles")
    for table in ("issue_submissions", "api_metrics", "pipeline_jobs", "role_audits", "news_feedback"):
        op.drop_table(table)
    op.drop_column("issue_follows", "reminder_opt_in")
    op.drop_constraint("uq_notifications_dedupe_key", "notifications", type_="unique")
    op.drop_column("notifications", "dedupe_key")
    for column in ("reviewed_at", "reviewed_by", "review_note", "review_status"):
        op.drop_column("issue_outcome_checks", column)
    op.drop_column("issue_outcomes", "evidence_url")
    op.drop_column("issue_outcomes", "volunteer_id")
    op.drop_column("issue_briefs", "success_criterion")
    op.drop_constraint("ck_users_staff_role", "users", type_="check")
    for column in ("analytics_opt_in", "interests", "staff_role"):
        op.drop_column("users", column)
