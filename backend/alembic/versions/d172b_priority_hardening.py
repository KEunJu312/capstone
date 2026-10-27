"""Single-use OAuth grants and transactional request replay records."""
from alembic import op
import sqlalchemy as sa
revision = 'd172b_priority'
down_revision = 'c9214f_news'
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table('auth_grants'):
        op.create_table('auth_grants',
            sa.Column('token_hash',sa.String(64),primary_key=True),
            sa.Column('purpose',sa.String(16),nullable=False),
            sa.Column('browser_hash',sa.String(64),nullable=False),
            sa.Column('payload',sa.Text(),nullable=False),
            sa.Column('expires_at',sa.DateTime(),nullable=False))
        op.create_index('ix_auth_grants_expires_at','auth_grants',['expires_at'])
    if not inspector.has_table('idempotency_records'):
        op.create_table('idempotency_records',
            sa.Column('user_id',sa.Integer(),sa.ForeignKey('users.id'),primary_key=True),
            sa.Column('key',sa.String(128),primary_key=True),
            sa.Column('request_hash',sa.String(64),nullable=False),
            sa.Column('response_json',sa.Text(),nullable=False),
            sa.Column('created_at',sa.DateTime(),nullable=False))


def downgrade():
    op.drop_table('idempotency_records')
    op.drop_table('auth_grants')
