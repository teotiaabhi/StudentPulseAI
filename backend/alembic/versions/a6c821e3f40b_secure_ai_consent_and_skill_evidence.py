"""secure AI consent and skill evidence provenance

Revision ID: a6c821e3f40b
Revises: 9c0a3f6b2e81
Create Date: 2026-12-10
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a6c821e3f40b"
down_revision: Union[str, Sequence[str], None] = "9c0a3f6b2e81"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "skill_evidence",
        sa.Column(
            "verification_provenance",
            sa.String(length=40),
            nullable=False,
            server_default="legacy_review",
        ),
    )
    op.add_column(
        "skill_evidence",
        sa.Column("review_required", sa.Boolean(), nullable=False, server_default=sa.true()),
    )

    evidence = sa.table(
        "skill_evidence",
        sa.column("verified", sa.Boolean()),
        sa.column("verification_provenance", sa.String(length=40)),
        sa.column("review_required", sa.Boolean()),
    )
    op.execute(
        sa.update(evidence).values(
            verified=sa.false(),
            verification_provenance="legacy_review",
            review_required=sa.true(),
        )
    )

    connection = op.get_bind()
    users = sa.table(
        "users",
        sa.column("id", sa.Integer()),
        sa.column("privacy_prefs", sa.JSON()),
    )
    for user_id, stored_preferences in connection.execute(
        sa.select(users.c.id, users.c.privacy_prefs)
    ):
        preferences = dict(stored_preferences) if isinstance(stored_preferences, dict) else {}
        preferences["allow_ai_evidence_analysis"] = False
        connection.execute(
            sa.update(users)
            .where(users.c.id == user_id)
            .values(privacy_prefs=preferences)
        )


def downgrade() -> None:
    op.drop_column("skill_evidence", "review_required")
    op.drop_column("skill_evidence", "verification_provenance")
