"""hours per credit and reporting periods

Adds the family's hours per credit, which starts at 120, the optional reporting
periods, and the progress report of a period to the reports that can be kept. No
period is created for existing data.

Forward-only: restore a backup to go back.

Revision ID: b2d5f8a31c46
Revises: a1c4e7f20b35
Create Date: 2026-12-27 10:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'b2d5f8a31c46'
down_revision: Union[str, None] = 'a1c4e7f20b35'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'settings',
        sa.Column('hours_per_credit', sa.Integer(), nullable=False, server_default='120'),
    )
    op.execute("ALTER TYPE report_kind ADD VALUE IF NOT EXISTS 'progress'")
    op.create_table(
        'reporting_periods',
        sa.Column('family_id', sa.Uuid(), sa.ForeignKey('families.id'), nullable=False),
        sa.Column(
            'student_id',
            sa.Uuid(),
            sa.ForeignKey('students.id', ondelete='CASCADE'),
            nullable=True,
        ),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=False),
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_reporting_periods_family_id', 'reporting_periods', ['family_id'])
    op.create_index('ix_reporting_periods_student_id', 'reporting_periods', ['student_id'])
