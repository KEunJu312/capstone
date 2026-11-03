"""Daily news editions, temporary comments and non-identifying historical totals."""
from alembic import op
import sqlalchemy as sa

revision = "s119_daily_news"
down_revision = "r118_service_completion"
branch_labels = depends_on = None


def upgrade():
    op.add_column("news_articles", sa.Column("edition_date", sa.Date()))
    op.add_column("news_articles", sa.Column("description", sa.Text(), nullable=False, server_default=""))
    op.create_index("ix_news_articles_edition_date", "news_articles", ["edition_date"])
    op.drop_constraint("ck_news_feedback_reaction", "news_feedback", type_="check")
    op.create_check_constraint("ck_news_feedback_reaction", "news_feedback", "reaction IN ('INTERESTED','LESS','LIKE','DISLIKE')")
    op.create_table("news_comments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("article_id", sa.Integer(), sa.ForeignKey("news_articles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("region_id", sa.Integer(), sa.ForeignKey("regions.id"), nullable=False),
        sa.Column("content", sa.String(1000), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False))
    op.create_index("ix_news_comments_article_id", "news_comments", ["article_id"])
    op.create_index("ix_news_comments_user_id", "news_comments", ["user_id"])
    op.create_table("news_daily_stats",
        sa.Column("edition_date", sa.Date(), primary_key=True),
        sa.Column("link_hash", sa.String(64), primary_key=True),
        sa.Column("source_region", sa.String(20), primary_key=True),
        sa.Column("participant_region", sa.String(20), primary_key=True),
        sa.Column("title", sa.Text(), nullable=False), sa.Column("link", sa.Text(), nullable=False),
        sa.Column("likes", sa.Integer()), sa.Column("dislikes", sa.Integer()),
        sa.Column("comments", sa.Integer()), sa.Column("participants", sa.Integer()))


def downgrade():
    op.drop_table("news_daily_stats")
    op.drop_table("news_comments")
    op.execute("DELETE FROM news_feedback WHERE reaction IN ('LIKE','DISLIKE')")
    op.drop_constraint("ck_news_feedback_reaction", "news_feedback", type_="check")
    op.create_check_constraint("ck_news_feedback_reaction", "news_feedback", "reaction IN ('INTERESTED','LESS')")
    op.drop_index("ix_news_articles_edition_date", "news_articles")
    op.drop_column("news_articles", "description")
    op.drop_column("news_articles", "edition_date")
