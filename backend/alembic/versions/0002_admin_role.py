"""add admin role

Revision ID: 0002
Revises: 0001
Create Date: 2026-01-02 00:00:00

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: Union[str, None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "admins",
        sa.Column(
            "role",
            sa.String(length=30),
            nullable=False,
            server_default="admin",
        ),
    )


def downgrade() -> None:
    op.drop_column("admins", "role")
