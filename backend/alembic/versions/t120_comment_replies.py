"""One-level replies and indexed comment pagination."""
from alembic import op
import sqlalchemy as sa

revision = "t120_comment_replies"
down_revision = "s119_daily_news"
branch_labels = depends_on = None


def upgrade():
    for table in ("comments", "news_comments"):
        op.add_column(table, sa.Column("parent_id", sa.Integer()))
        op.add_column(table, sa.Column("deleted", sa.Boolean(), nullable=False, server_default=sa.false()))
        op.create_foreign_key(f"fk_{table}_parent", table, table, ["parent_id"], ["id"], ondelete="SET NULL")
        op.create_index(f"ix_{table}_parent_id", table, ["parent_id"])
    op.create_index("ix_comments_post_created", "comments", ["post_id", "created_at", "id"])
    op.create_table("volunteer_comments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("volunteer_id", sa.Integer(), sa.ForeignKey("volunteers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("content", sa.String(1000), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("parent_id", sa.Integer(), sa.ForeignKey("volunteer_comments.id", ondelete="SET NULL")),
        sa.Column("deleted", sa.Boolean(), nullable=False, server_default=sa.false()))
    for column in ("volunteer_id", "user_id", "parent_id"):
        op.create_index("ix_volunteer_comments_" + column, "volunteer_comments", [column])


def downgrade():
    op.drop_table("volunteer_comments")
    op.drop_index("ix_comments_post_created", "comments")
    for table in ("news_comments", "comments"):
        op.drop_index(f"ix_{table}_parent_id", table)
        op.drop_constraint(f"fk_{table}_parent", table, type_="foreignkey")
        op.drop_column(table, "deleted")
        op.drop_column(table, "parent_id")
