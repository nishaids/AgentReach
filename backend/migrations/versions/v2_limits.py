"""Support indexed owner erasure, expiry sweeps and shared owner quotas."""

import sqlalchemy as sa
from alembic import op

revision = "v2"
down_revision = "v1"


def upgrade() -> None:
    op.create_index("ix_share_owner_key", "shares", ["owner", "key"])
    op.create_index("ix_share_expiry", "shares", ["expires", "id"])
    op.create_table(
        "owner_quotas",
        sa.Column("owner", sa.String(), primary_key=True),
        sa.Column("minute", sa.BigInteger(), nullable=False),
        sa.Column("used", sa.Integer(), nullable=False),
    )
    op.create_index("ix_quota_minute", "owner_quotas", ["minute", "owner"])


def downgrade() -> None:
    op.drop_table("owner_quotas")
    op.drop_index("ix_share_expiry", table_name="shares")
    op.drop_index("ix_share_owner_key", table_name="shares")
