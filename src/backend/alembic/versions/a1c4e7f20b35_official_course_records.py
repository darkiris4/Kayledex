"""official course records

Adds the versions of a course record that has been finalised, the reports kept as
files and the passing cutoff of a grade scale, which starts at 60 percent. Nothing is
finalised or archived for existing data.

Forward-only: restore a backup to go back.

Revision ID: a1c4e7f20b35
Revises: f2a3b4c5d6e7
Create Date: 2026-12-27 09:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = 'a1c4e7f20b35'
down_revision: Union[str, None] = 'f2a3b4c5d6e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _timestamps() -> list[sa.Column]:
    return [
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade() -> None:
    op.add_column(
        'grade_scales',
        sa.Column('passing_percentage', sa.Numeric(5, 2), nullable=False, server_default='60'),
    )

    op.create_table(
        'course_record_versions',
        sa.Column(
            'course_record_id',
            sa.Uuid(),
            sa.ForeignKey('course_records.id', ondelete='CASCADE'),
            nullable=False,
        ),
        sa.Column('number', sa.Integer(), nullable=False),
        sa.Column('finalised_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('curriculum_name', sa.String(200), nullable=False),
        sa.Column('subject_name', sa.String(100), nullable=False),
        sa.Column('grade_level', sa.String(50), nullable=True),
        sa.Column('description', sa.String(2000), nullable=True),
        sa.Column('completion_date', sa.Date(), nullable=False),
        sa.Column('grade_percentage', sa.Numeric(5, 2), nullable=True),
        sa.Column('grade_letter', sa.String(5), nullable=True),
        sa.Column('grade_text', sa.String(20), nullable=True),
        sa.Column('minutes_logged', sa.Integer(), nullable=False),
        sa.Column('credit', sa.Numeric(4, 2), nullable=True),
        sa.Column('credit_earned', sa.Numeric(4, 2), nullable=True),
        sa.Column('bands', sa.JSON(), nullable=True),
        sa.Column('passing_percentage', sa.Numeric(5, 2), nullable=False),
        sa.Column('fingerprint', sa.String(64), nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('course_record_id', 'number', name='uq_course_record_version'),
    )

    op.create_table(
        'archived_reports',
        sa.Column('student_id', sa.Uuid(), sa.ForeignKey('students.id'), nullable=False),
        sa.Column('kind', sa.Enum('report_card', 'transcript', name='report_kind'), nullable=False),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('filename', sa.String(255), nullable=False),
        sa.Column('storage_path', sa.String(500), nullable=False),
        sa.Column('sha256', sa.String(64), nullable=False),
        *_timestamps(),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_archived_reports_student_id', 'archived_reports', ['student_id'])
