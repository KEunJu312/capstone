"""Keep report revisions and prevent rewards on reapproval."""
from alembic import op
import sqlalchemy as sa

revision = "w123_certification_revision"
down_revision = "v122_social_email"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("volunteer_certifications", sa.Column("revision", sa.Integer(), nullable=False, server_default="1"))
    op.add_column("volunteer_certifications", sa.Column("updated_at", sa.DateTime(), nullable=True))
    op.add_column("volunteer_certifications", sa.Column("reward_processed", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    op.drop_column("volunteer_certifications", "reward_processed")
    op.drop_column("volunteer_certifications", "updated_at")
    op.drop_column("volunteer_certifications", "revision")
