"""add clip editor_state and export columns

Revision ID: c4e8a91b2d03
Revises: fd1fcafda175
Create Date: 2026-09-01 03:56:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


revision: str = "c4e8a91b2d03"
down_revision: Union[str, Sequence[str], None] = "fd1fcafda175"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("clips", sa.Column("editor_state", JSONB(), nullable=True))
    op.add_column("clips", sa.Column("editor_updated_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("clips", sa.Column("rendered_filename", sa.String(length=500), nullable=True))
    op.add_column("clips", sa.Column("rendered_path", sa.String(length=1000), nullable=True))
    op.add_column(
        "clips",
        sa.Column("export_status", sa.String(length=50), server_default="idle", nullable=False),
    )
    op.add_column(
        "clips",
        sa.Column("export_progress", sa.Integer(), server_default="0", nullable=True),
    )
    op.add_column("clips", sa.Column("export_error", sa.Text(), nullable=True))
    op.add_column("clips", sa.Column("export_task_id", sa.String(length=255), nullable=True))


def downgrade() -> None:
    op.drop_column("clips", "export_task_id")
    op.drop_column("clips", "export_error")
    op.drop_column("clips", "export_progress")
    op.drop_column("clips", "export_status")
    op.drop_column("clips", "rendered_path")
    op.drop_column("clips", "rendered_filename")
    op.drop_column("clips", "editor_updated_at")
    op.drop_column("clips", "editor_state")
