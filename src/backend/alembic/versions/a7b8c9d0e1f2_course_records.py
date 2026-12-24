"""completion review: course records and subject notes

A course record is the family's statement that a finished curriculum fulfilled a
course. An enrollment also keeps the summary of the evidence it was completed on,
and which state of its lessons the completion review was last dismissed at. Nothing
is created for existing data.

Forward-only: restore a backup to go back.

Revision ID: a7b8c9d0e1f2
Revises: f6a7b8c9d0e1
Create Date: 2026-12-24 18:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'a7b8c9d0e1f2'
down_revision: Union[str, None] = 'f6a7b8c9d0e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade() -> None:
    op.add_column('enrollments', sa.Column('completion_summary', sa.JSON(), nullable=True))
    op.add_column('enrollments', sa.Column('review_dismissed', sa.String(64), nullable=True))

    op.create_table(
        'course_records',
        sa.Column('student_id', sa.Uuid(), sa.ForeignKey('students.id'), nullable=False),
        sa.Column('enrollment_id', sa.Uuid(), sa.ForeignKey('enrollments.id'), nullable=False),
        sa.Column('subject_id', sa.Uuid(), sa.ForeignKey('subjects.id'), nullable=False),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('grade_level', sa.String(50), nullable=True),
        sa.Column('completion_date', sa.Date(), nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('enrollment_id', name='uq_course_record_enrollment'),
    )
    op.create_index('ix_course_records_student_id', 'course_records', ['student_id'])
    op.create_index('ix_course_records_subject_id', 'course_records', ['subject_id'])

    op.create_table(
        'subject_notes',
        sa.Column('student_id', sa.Uuid(), sa.ForeignKey('students.id'), nullable=False),
        sa.Column('subject_id', sa.Uuid(), sa.ForeignKey('subjects.id'), nullable=False),
        sa.Column(
            'enrollment_id',
            sa.Uuid(),
            sa.ForeignKey('enrollments.id', ondelete='SET NULL'),
            nullable=True,
        ),
        sa.Column('date', sa.Date(), nullable=False),
        sa.Column('text', sa.String(2000), nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_subject_notes_student_id', 'subject_notes', ['student_id'])
    op.create_index('ix_subject_notes_subject_id', 'subject_notes', ['subject_id'])
