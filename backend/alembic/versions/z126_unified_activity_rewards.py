"""Separate activity origin from future time rewards; preserve amounts already paid."""
from alembic import op

revision = "z126_unified_activity_rewards"
down_revision = "y125_activity_time_rewards"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("UPDATE volunteers SET reward_policy = 'TIME_V2'")
    op.execute("""UPDATE volunteers AS v SET activity_type = CASE
        WHEN u.is_admin OR u.staff_role = 'COORDINATOR' THEN 'OFFICIAL' ELSE 'COMMUNITY' END
        FROM users AS u WHERE u.id = v.user_id""")


def downgrade():
    # Paid history is never rewritten; the previous policy cannot be inferred safely.
    raise RuntimeError("Restore the pre-release backup to restore previous reward policies")
