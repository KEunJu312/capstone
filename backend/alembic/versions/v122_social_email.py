"""Keep provider contact email separate from unique local login credentials."""
from alembic import op
import sqlalchemy as sa

revision = "v122_social_email"
down_revision = "u121_private_messages"
branch_labels = depends_on = None


def upgrade():
    op.add_column("users", sa.Column("social_email", sa.String(254), nullable=True))


def downgrade():
    op.drop_column("users", "social_email")
