"""add community networking

Revision ID: 4de7b3b0a1f2
Revises: 2c02694942fe
Create Date: 2026-12-04

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "4de7b3b0a1f2"
down_revision: Union[str, Sequence[str], None] = "2c02694942fe"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "community_connection_requests",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("pair_low_user_id", sa.Integer(), nullable=False),
        sa.Column("pair_high_user_id", sa.Integer(), nullable=False),
        sa.Column("sender_user_id", sa.Integer(), nullable=False),
        sa.Column("recipient_user_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("pair_low_user_id < pair_high_user_id", name="ck_community_request_pair_order"),
        sa.CheckConstraint("sender_user_id != recipient_user_id", name="ck_community_request_not_self"),
        sa.ForeignKeyConstraint(["pair_low_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["pair_high_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sender_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_community_connection_requests_id", "community_connection_requests", ["id"], unique=False)
    op.create_index(
        "uq_community_pending_request_pair",
        "community_connection_requests",
        ["pair_low_user_id", "pair_high_user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
        sqlite_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        "ix_community_requests_sender_status",
        "community_connection_requests",
        ["sender_user_id", "status"],
        unique=False,
    )
    op.create_index(
        "ix_community_requests_recipient_status",
        "community_connection_requests",
        ["recipient_user_id", "status"],
        unique=False,
    )

    op.create_table(
        "community_connections",
        sa.Column("user_low_id", sa.Integer(), nullable=False),
        sa.Column("user_high_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("user_low_id < user_high_id", name="ck_community_connection_pair_order"),
        sa.ForeignKeyConstraint(["user_low_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_high_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_low_id", "user_high_id"),
    )
    op.create_index(
        "ix_community_connections_high_user",
        "community_connections",
        ["user_high_id"],
        unique=False,
    )

    op.create_table(
        "community_blocks",
        sa.Column("blocker_user_id", sa.Integer(), nullable=False),
        sa.Column("blocked_user_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["blocker_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["blocked_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("blocker_user_id", "blocked_user_id"),
    )

    op.create_table(
        "community_reports",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("reporter_user_id", sa.Integer(), nullable=False),
        sa.Column("reported_user_id", sa.Integer(), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("description", sa.String(length=1000), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("reporter_user_id != reported_user_id", name="ck_community_report_not_self"),
        sa.ForeignKeyConstraint(["reporter_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reported_user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_community_reports_id", "community_reports", ["id"], unique=False)
    op.create_index(
        "ix_community_reports_reporter_created",
        "community_reports",
        ["reporter_user_id", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_community_reports_reporter_created", table_name="community_reports")
    op.drop_index("ix_community_reports_id", table_name="community_reports")
    op.drop_table("community_reports")
    op.drop_table("community_blocks")
    op.drop_index("ix_community_connections_high_user", table_name="community_connections")
    op.drop_table("community_connections")
    op.drop_index("ix_community_requests_recipient_status", table_name="community_connection_requests")
    op.drop_index("ix_community_requests_sender_status", table_name="community_connection_requests")
    op.drop_index("uq_community_pending_request_pair", table_name="community_connection_requests")
    op.drop_index("ix_community_connection_requests_id", table_name="community_connection_requests")
    op.drop_table("community_connection_requests")
