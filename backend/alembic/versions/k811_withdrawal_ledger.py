"""Withdrawal reasons and 30-day rejoin guard; no FK to deleted users."""
from alembic import op
import sqlalchemy as sa

revision = "k811_withdrawal_ledger"
down_revision = "j710_mission_date_unique"
branch_labels = None
depends_on = None


def upgrade():
    if sa.inspect(op.get_bind()).has_table("withdrawals"):
        return
    op.create_table("withdrawals",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("account_label", sa.String(300), nullable=False),
        sa.Column("login_provider", sa.String(16), nullable=False),
        sa.Column("email_hash", sa.String(64)),
        sa.Column("social_hash", sa.String(64)),
        sa.Column("identity_hash", sa.String(64)),
        sa.Column("reason", sa.String(24), nullable=False),
        sa.Column("detail", sa.String(500), nullable=False),
        sa.Column("withdrawn_at", sa.DateTime(), nullable=False),
        sa.Column("rejoin_available_at", sa.DateTime(), nullable=False))
    for name in ("email_hash", "social_hash", "identity_hash", "rejoin_available_at"):
        op.create_index("ix_withdrawals_" + name, "withdrawals", [name])


def downgrade():
    op.drop_table("withdrawals")
