"""graduation plan

Adds the categories of a student's graduation plan and the subjects each counts. No plan
is created for existing data.

Forward-only: restore a backup to go back.

Revision ID: d4f7b0c53e68
Revises: c3e6a9b42d57
Create Date: 2026-12-27 12:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'd4f7b0c53e68'
down_revision: Union[str, None] = 'c3e6a9b42d57'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'graduation_categories',
        sa.Column('student_id', sa.Uuid(), sa.ForeignKey('students.id'), nullable=False),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('credits', sa.Numeric(4, 2), nullable=False),
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_graduation_categories_student_id', 'graduation_categories', ['student_id']
    )
    op.create_table(
        'graduation_category_subjects',
        sa.Column(
            'category_id',
            sa.Uuid(),
            sa.ForeignKey('graduation_categories.id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.Column(
            'subject_id',
            sa.Uuid(),
            sa.ForeignKey('subjects.id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint('category_id', 'subject_id'),
    )
