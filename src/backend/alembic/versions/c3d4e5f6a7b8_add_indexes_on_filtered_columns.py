"""add indexes on filtered columns

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-23 09:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


revision: str = 'c3d4e5f6a7b8'
down_revision: Union[str, None] = 'b2c3d4e5f6a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# PostgreSQL does not index foreign key columns by itself. school_days.school_year_id and
# settings.family_id are already covered by their unique constraints.
INDEXES = [
    ('assessments', ['student_id', 'date']),
    ('assessments', ['subject_id']),
    ('assessments', ['course_id']),
    ('attachments', ['associated_type', 'associated_id']),
    ('courses', ['school_year_id']),
    ('curricula', ['course_id']),
    ('grade_scale_bands', ['grade_scale_id']),
    ('grade_scales', ['family_id']),
    ('instruction_records', ['school_day_id']),
    ('instruction_records', ['subject_id']),
    ('lessons', ['curriculum_id']),
    ('school_years', ['student_id']),
    ('students', ['family_id']),
    ('subjects', ['family_id']),
]


def _name(table: str, columns: list[str]) -> str:
    return f"ix_{table}_{'_'.join(columns)}"


def upgrade() -> None:
    for table, columns in INDEXES:
        op.create_index(_name(table, columns), table, columns)


def downgrade() -> None:
    for table, columns in reversed(INDEXES):
        op.drop_index(_name(table, columns), table_name=table)
