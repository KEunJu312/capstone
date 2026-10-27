"""Residence validity, versioned consent, and short-lived authentication flows."""
from alembic import op
import sqlalchemy as sa

revision = "h508_account_verification"
down_revision = "g407_profile_photo"
branch_labels = depends_on = None


def upgrade():
    columns = {c["name"] for c in sa.inspect(op.get_bind()).get_columns("users")}
    for name, kind in (("residence_verified_at", sa.DateTime()), ("residence_region_id", sa.Integer()),
                       ("consented_at", sa.DateTime()), ("consent_version", sa.String(32)), ("location_consent_version", sa.String(32))):
        if name not in columns:
            op.add_column("users", sa.Column(name, kind, nullable=True))
    if "context" not in {c["name"] for c in sa.inspect(op.get_bind()).get_columns("account_challenges")}:
        op.add_column("account_challenges", sa.Column("context", sa.JSON(), nullable=True))
    regions = sa.table("regions", sa.column("id", sa.Integer()), sa.column("name", sa.String()))
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        bind.execute(sa.text("LOCK TABLE regions IN SHARE ROW EXCLUSIVE MODE"))
        # Keep the serial sequence ahead of legacy manually inserted IDs without rewinding it.
        bind.execute(sa.text("SELECT setval(pg_get_serial_sequence('regions', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM regions), 1), COALESCE(pg_sequence_last_value(pg_get_serial_sequence('regions', 'id')::regclass), 1)), true)"))
    for district in ("기흥구", "수지구", "처인구"):
        name = f"경기도 용인시 {district}"
        if not bind.execute(sa.select(regions.c.id).where(regions.c.name == name)).first():
            bind.execute(regions.insert().values(name=name))


def downgrade():
    op.drop_column("account_challenges", "context")
    for name in ("location_consent_version", "consent_version", "consented_at", "residence_region_id", "residence_verified_at"):
        op.drop_column("users", name)
