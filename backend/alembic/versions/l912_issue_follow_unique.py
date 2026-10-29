"""Require one scrap per user/post; preserve legacy rows for manual review."""
from alembic import op
import sqlalchemy as sa

revision = "l912_issue_follow_unique"
down_revision = "k811_withdrawal_ledger"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    invalid = bind.execute(sa.text("""SELECT 1 FROM issue_follows
        GROUP BY user_id, post_id
        HAVING COUNT(*) > 1 OR user_id IS NULL OR post_id IS NULL LIMIT 1""")).first()
    if invalid:
        raise RuntimeError("Review duplicate/NULL issue follows before migration; no records were deleted.")
    columns = {c["name"]: c for c in sa.inspect(bind).get_columns("issue_follows")}
    for name in ("user_id", "post_id"):
        if columns[name]["nullable"]:
            op.alter_column("issue_follows", name, existing_type=sa.Integer(), nullable=False)
    constraints = {c["name"] for c in sa.inspect(bind).get_unique_constraints("issue_follows")}
    if "uq_issue_follow_user_post" not in constraints:
        op.create_unique_constraint("uq_issue_follow_user_post", "issue_follows", ["user_id", "post_id"])


def downgrade():
    op.drop_constraint("uq_issue_follow_user_post", "issue_follows", type_="unique")
    for name in ("user_id", "post_id"):
        op.alter_column("issue_follows", name, existing_type=sa.Integer(), nullable=True)
