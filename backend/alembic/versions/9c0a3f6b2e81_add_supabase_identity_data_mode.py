"""add Supabase identity and per-user data mode

Revision ID: 9c0a3f6b2e81
Revises: 4de7b3b0a1f2
Create Date: 2026-12-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9c0a3f6b2e81"
down_revision: Union[str, Sequence[str], None] = "4de7b3b0a1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("supabase_auth_id", sa.String(length=36), nullable=True))
    op.add_column("users", sa.Column("avatar_url", sa.String(length=1000), nullable=True))
    op.add_column(
        "users",
        sa.Column("data_mode", sa.String(length=10), server_default="demo", nullable=False),
    )
    op.create_index("ix_users_supabase_auth_id", "users", ["supabase_auth_id"], unique=True)
    op.execute("UPDATE users SET data_mode = 'real' WHERE onboarding_completed IS TRUE")


def downgrade() -> None:
    op.drop_index("ix_users_supabase_auth_id", table_name="users")
    op.drop_column("users", "data_mode")
    op.drop_column("users", "avatar_url")
    op.drop_column("users", "supabase_auth_id")
