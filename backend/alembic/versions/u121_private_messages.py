"""Private mailboxes; identities stay server-side even for anonymous replies."""
from alembic import op
import sqlalchemy as sa

revision = "u121_private_messages"
down_revision = "t120_comment_replies"
branch_labels = depends_on = None


def upgrade():
    op.create_table("private_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sender_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("recipient_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_name", sa.String(100), nullable=False),
        sa.Column("recipient_name", sa.String(100), nullable=False),
        sa.Column("is_anonymous", sa.Boolean(), nullable=False),
        sa.Column("content", sa.String(2000), nullable=False),
        sa.Column("request_key", sa.String(36), nullable=False),
        sa.Column("request_hash", sa.String(64), nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("sender_id", "request_key", name="uq_message_sender_request"),
        sa.CheckConstraint("sender_id <> recipient_id", name="ck_message_different_users"))
    for role in ("sender", "recipient"):
        op.create_index(f"ix_message_{role}_created", "private_messages", [f"{role}_id", "created_at", "id"])


def downgrade():
    op.drop_table("private_messages")
