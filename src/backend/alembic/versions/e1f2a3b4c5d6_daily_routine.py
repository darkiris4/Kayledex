"""daily routine

The subjects a student usually does on given days of the week, and the days an item was
skipped.

Forward-only: restore a backup to go back.

Revision ID: e1f2a3b4c5d6
Revises: d0e1f2a3b4c5
Create Date: 2026-12-27 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'e1f2a3b4c5d6'
down_revision: Union[str, None] = 'd0e1f2a3b4c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _common() -> list[sa.Column]:
    return [
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    ]


def _key(column: str, target: str, ondelete: str, nullable: bool = False) -> sa.Column:
    return sa.Column(
        column, sa.Uuid(), sa.ForeignKey(f'{target}.id', ondelete=ondelete), nullable=nullable
    )


def upgrade() -> None:
    op.create_table(
        'routine_items',
        *_common(),
        _key('student_id', 'students', 'CASCADE'),
        _key('subject_id', 'subjects', 'CASCADE'),
        _key('enrollment_id', 'enrollments', 'SET NULL', nullable=True),
        sa.Column('activity_description', sa.String(1000), nullable=True),
        sa.Column('duration_minutes', sa.Integer(), nullable=True),
        sa.Column('start_time', sa.Time(), nullable=True),
        sa.Column('weekdays', postgresql.ARRAY(sa.Integer()), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
    )
    for column in ('student_id', 'subject_id', 'enrollment_id'):
        op.create_index(f'ix_routine_items_{column}', 'routine_items', [column])
    op.create_table(
        'routine_skips',
        *_common(),
        _key('routine_item_id', 'routine_items', 'CASCADE'),
        sa.Column('date', sa.Date(), nullable=False),
        sa.UniqueConstraint('routine_item_id', 'date', name='uq_routine_skip_day'),
    )
