"""Persist activity categories and selected meeting points."""
from alembic import op
import sqlalchemy as sa

revision = "d104_activity_place"
down_revision = "c9214f_news"
branch_labels = None
depends_on = None


def upgrade():
    existing = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("volunteers")}
    for column in (
        sa.Column("service_category", sa.String(24), nullable=False, server_default="OTHER"),
        sa.Column("location_address", sa.String(300), nullable=True),
        sa.Column("latitude", sa.Float(), nullable=True),
        sa.Column("longitude", sa.Float(), nullable=True),
    ):
        if column.name not in existing:
            op.add_column("volunteers", column)


def downgrade():
    for name in ("longitude", "latitude", "location_address", "service_category"):
        op.drop_column("volunteers", name)
