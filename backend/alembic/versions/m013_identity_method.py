"""Record the verification source without treating test phone hashes as CI."""
from alembic import op
import sqlalchemy as sa

revision = "m013_identity_method"
down_revision = "l912_issue_follow_unique"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("identity_verification_method", sa.String(20), nullable=True))


def downgrade():
    op.drop_column("users", "identity_verification_method")
