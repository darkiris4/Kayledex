"""reading log

Adds the books each student reads. It starts empty.

Forward-only: restore a backup to go back.

Revision ID: a7c0e3f86b91
Revises: f6b9d2e75a80
Create Date: 2026-12-27 15:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'a7c0e3f86b91'
down_revision: Union[str, None] = 'f6b9d2e75a80'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'reading_log_entries',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('student_id', sa.Uuid(), nullable=False),
        sa.Column('title', sa.String(length=300), nullable=False),
        sa.Column('author', sa.String(length=200), nullable=True),
        sa.Column('started_date', sa.Date(), nullable=True),
        sa.Column('finished_date', sa.Date(), nullable=True),
        sa.Column('notes', sa.String(length=2000), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['student_id'], ['students.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        op.f('ix_reading_log_entries_student_id'), 'reading_log_entries', ['student_id']
    )


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back.")
