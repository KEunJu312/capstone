"""Add nickname update timestamp.

Revision ID: b7d1f2c4a601
Revises: 42c5015c79f0
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7d1f2c4a601"
down_revision: Union[str, Sequence[str], None] = "42c5015c79f0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("nickname_updated_at", sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("users", "nickname_updated_at")
