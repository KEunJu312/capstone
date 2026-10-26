"""Add provider-neutral regional news cache."""
from alembic import op
import sqlalchemy as sa
revision = 'c9214f_news'
down_revision = 'b7d1f2c4a601'
branch_labels = None
depends_on = None


def upgrade():
    existing = sa.inspect(op.get_bind())
    if not existing.has_table('news_sync_runs'):
        op.create_table('news_sync_runs',
            sa.Column('run_date',sa.String(10),primary_key=True),
            sa.Column('completed_at',sa.DateTime(timezone=True),nullable=False))
    if not existing.has_table('news_articles'):
        op.create_table('news_articles',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('query', sa.String(200), nullable=False),
            sa.Column('link', sa.Text(), nullable=False),
            sa.Column('link_hash', sa.String(64), nullable=False),
            sa.Column('title', sa.Text(), nullable=False),
            sa.Column('published_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('fetched_at', sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint('query','link_hash',name='uq_news_query_link'))
        op.create_index('ix_news_articles_query','news_articles',['query'])

def downgrade():
    op.drop_table('news_articles')
    op.drop_table('news_sync_runs')
