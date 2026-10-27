"""Repair legacy coupon balances and add account/support storage."""
from alembic import op
import sqlalchemy as sa

revision = "e205_account_support"
down_revision = "d104_activity_place"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {column["name"] for column in sa.inspect(bind).get_columns("purchases")}
    repair_total = "total_amount" not in columns
    repair_remaining = "remaining_balance" not in columns
    for name in ("total_amount", "remaining_balance"):
        if name not in columns:
            op.add_column("purchases", sa.Column(name, sa.Integer(), nullable=False, server_default="0"))
    if repair_total:
        op.execute("""UPDATE purchases SET total_amount = GREATEST(COALESCE(products.price, 0), 0)
            FROM products WHERE purchases.product_id = products.id""")
    if repair_remaining:
        op.execute("UPDATE purchases SET remaining_balance = CASE WHEN is_used THEN 0 ELSE GREATEST(COALESCE(total_amount, 0), 0) END")
    columns = {column["name"] for column in sa.inspect(bind).get_columns("users")}
    for column in (
        sa.Column("phone_number", sa.String(32)),
        sa.Column("country", sa.String(2), nullable=False, server_default="KR"),
        sa.Column("phone_verified_at", sa.DateTime()),
        sa.Column("email_verified_at", sa.DateTime()),
        sa.Column("identity_reference_hash", sa.String(64)),
        sa.Column("session_version", sa.Integer(), nullable=False, server_default="0"),
    ):
        if column.name not in columns:
            op.add_column("users", column)
    indexes = {index["name"] for index in sa.inspect(bind).get_indexes("users")}
    if "uq_users_identity_reference_hash" not in indexes:
        op.create_index("uq_users_identity_reference_hash", "users", ["identity_reference_hash"], unique=True)
    if "uq_users_verified_phone" not in indexes:
        op.create_index("uq_users_verified_phone", "users", ["phone_number"], unique=True, postgresql_where=sa.text("phone_verified_at IS NOT NULL"))
    from app.database import Base
    import app.models
    for name in ("account_challenges", "user_preferences", "platform_notices", "support_tickets", "support_replies"):
        if name in Base.metadata.tables:
            Base.metadata.tables[name].create(bind, checkfirst=True)


def downgrade():
    for name in ("support_replies", "support_tickets", "platform_notices", "user_preferences", "account_challenges"):
        op.drop_table(name)
    for name in ("session_version", "identity_reference_hash", "email_verified_at", "phone_verified_at", "country", "phone_number"):
        op.drop_column("users", name)
    # Coupon balances are financial records and deliberately remain intact.
