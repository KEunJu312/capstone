"""Optional account profile photo; preserves existing accounts."""
from alembic import op
import sqlalchemy as sa

revision = "g407_profile_photo"
down_revision = "f306_post_image"
branch_labels = depends_on = None


def upgrade():
    if "profile_image_url" not in {column["name"] for column in sa.inspect(op.get_bind()).get_columns("users")}:
        op.add_column("users", sa.Column("profile_image_url", sa.String(), nullable=True))


def downgrade():
    op.drop_column("users", "profile_image_url")
