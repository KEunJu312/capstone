"""Keep the selected pet appearance with its owner across devices."""
from alembic import op
import sqlalchemy as sa

revision = "a127_pet_appearance"
down_revision = "z126_unified_activity_rewards"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("pet_appearance", sa.Integer(), nullable=True))
    op.create_check_constraint("ck_users_pet_appearance", "users", "pet_appearance BETWEEN 0 AND 3")


def downgrade():
    op.drop_constraint("ck_users_pet_appearance", "users", type_="check")
    op.drop_column("users", "pet_appearance")
