"""Add an optional uploaded image to community posts."""
from alembic import op
import sqlalchemy as sa

revision = "f306_post_image"
down_revision = "e205_account_support"
branch_labels = None
depends_on = None


def upgrade():
    if "image_url" not in {column["name"] for column in sa.inspect(op.get_bind()).get_columns("posts")}:
        op.add_column("posts", sa.Column("image_url", sa.String(), nullable=True))


def downgrade():
    op.drop_column("posts", "image_url")
