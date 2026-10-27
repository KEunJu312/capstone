"""Join account verification and priority security migration branches."""
revision = "i609_merge_account_priority"
down_revision = ("h508_account_verification", "d172b_priority")
branch_labels = None
depends_on = None


def upgrade():
    pass


def downgrade():
    pass
