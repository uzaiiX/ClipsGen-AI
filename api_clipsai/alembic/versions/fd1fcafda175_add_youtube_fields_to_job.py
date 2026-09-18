"""add_youtube_fields_to_job

Revision ID: fd1fcafda175
Revises: 700f779a2d0e
Create Date: 2026-05-14 11:07:03.604788

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa



# revision identifiers, used by Alembic.
revision: str = 'fd1fcafda175'
down_revision: Union[str, Sequence[str], None] = '700f779a2d0e'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add YouTube source columns. Indexes already exist from initial_schema."""
    op.add_column("jobs", sa.Column("source_type", sa.String(length=20), nullable=True))
    op.execute("UPDATE jobs SET source_type = 'upload'")
    op.alter_column("jobs", "source_type", nullable=False)
    op.add_column("jobs", sa.Column("youtube_url", sa.String(length=2000), nullable=True))
    op.add_column("jobs", sa.Column("youtube_title", sa.String(length=500), nullable=True))


def downgrade() -> None:
    """Remove YouTube source columns. Leave job indexes from initial_schema."""
    op.drop_column("jobs", "youtube_title")
    op.drop_column("jobs", "youtube_url")
    op.drop_column("jobs", "source_type")
