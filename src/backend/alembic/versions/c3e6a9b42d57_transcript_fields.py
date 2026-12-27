"""transcript fields

Adds the level of a finalised course, whether work below ninth grade counts for high
school, and the year a record is listed under. Records already finalised have no level
and are not marked.

Forward-only: restore a backup to go back.

Revision ID: c3e6a9b42d57
Revises: b2d5f8a31c46
Create Date: 2026-12-27 11:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'c3e6a9b42d57'
down_revision: Union[str, None] = 'b2d5f8a31c46'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('course_records', sa.Column('transcript_year', sa.String(100), nullable=True))
    op.add_column('course_record_versions', sa.Column('level', sa.String(10), nullable=True))
    op.add_column(
        'course_record_versions',
        sa.Column('high_school_credit', sa.Boolean(), nullable=False, server_default='false'),
    )
