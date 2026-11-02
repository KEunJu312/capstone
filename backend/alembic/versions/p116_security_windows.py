"""Shared login/residence budgets without retaining IPs or coordinates."""
from alembic import op
import sqlalchemy as sa
revision = "p116_security_windows"
down_revision = "o115_issue_workspace"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("security_windows", sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("count", sa.Integer(), nullable=False), sa.Column("expires_at", sa.DateTime(), nullable=False))
    op.create_index("ix_security_windows_expires_at", "security_windows", ["expires_at"])


def downgrade():
    op.drop_table("security_windows")
