"""assignments: status, optional date and a required enrollment

An assessment becomes an assignment of one enrollment, either to do or done. It has a
date once it is done, and its subject is that of the enrollment.

Assessments recorded without an enrollment are gathered under a "no fixed end"
enrollment for the student and subject. Its library entry is archived, and it has no
start date, so it is never taken to be a curriculum in use.

Forward-only: restore a backup to go back.

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-24 12:00:00.000000

"""
import uuid
from datetime import datetime, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'e5f6a7b8c9d0'
down_revision: Union[str, None] = 'd4e5f6a7b8c9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


assignment_status = postgresql.ENUM('todo', 'done', name='assignment_status', create_type=False)
HOLDING_REASON = 'Holds work recorded without a curriculum'


def _adopt_unassigned() -> None:
    bind = op.get_bind()
    now = datetime.now(timezone.utc)
    groups = bind.execute(
        sa.text(
            """
            SELECT a.student_id, a.subject_id, s.family_id, j.name AS subject_name,
                   max(a.date) AS last_date
            FROM assessments a
            JOIN students s ON s.id = a.student_id
            JOIN subjects j ON j.id = a.subject_id
            WHERE a.enrollment_id IS NULL
            GROUP BY a.student_id, a.subject_id, s.family_id, j.name
            ORDER BY j.name, a.student_id
            """
        )
    ).mappings().all()

    library: dict[uuid.UUID, uuid.UUID] = {}
    for group in groups:
        name = f"Other {group['subject_name'].strip()} work"[:200]
        shared = {
            'subject_id': group['subject_id'],
            'name': name,
            'now': now,
        }
        entry_id = library.get(group['subject_id'])
        if entry_id is None:
            entry_id = library[group['subject_id']] = uuid.uuid4()
            bind.execute(
                sa.text(
                    "INSERT INTO curricula (id, family_id, subject_id, archived, name, "
                    "tracking, created_at, updated_at) VALUES (:id, :family_id, "
                    ":subject_id, true, :name, 'open', :now, :now)"
                ),
                {**shared, 'id': entry_id, 'family_id': group['family_id']},
            )

        enrollment_id = uuid.uuid4()
        bind.execute(
            sa.text(
                "INSERT INTO enrollments (id, student_id, curriculum_id, subject_id, "
                "copied_at, status, end_reason, name, tracking, created_at, updated_at) "
                "VALUES (:id, :student_id, :curriculum_id, :subject_id, :now, 'paused', "
                ":reason, :name, 'open', :now, :now)"
            ),
            {
                **shared,
                'id': enrollment_id,
                'student_id': group['student_id'],
                'curriculum_id': entry_id,
                'reason': HOLDING_REASON,
            },
        )
        bind.execute(
            sa.text(
                "INSERT INTO enrollment_status_events (id, enrollment_id, status, date, "
                "reason, created_at, updated_at) VALUES (:id, :enrollment_id, 'paused', "
                ":date, :reason, :now, :now)"
            ),
            {
                'id': uuid.uuid4(),
                'enrollment_id': enrollment_id,
                'date': group['last_date'],
                'reason': HOLDING_REASON,
                'now': now,
            },
        )
        bind.execute(
            sa.text(
                "UPDATE assessments SET enrollment_id = :enrollment_id, lesson_number = NULL "
                "WHERE enrollment_id IS NULL AND student_id = :student_id "
                "AND subject_id = :subject_id"
            ),
            {
                'enrollment_id': enrollment_id,
                'student_id': group['student_id'],
                'subject_id': group['subject_id'],
            },
        )


def upgrade() -> None:
    assignment_status.create(op.get_bind())
    op.add_column(
        'assessments',
        sa.Column('status', assignment_status, nullable=False, server_default='done'),
    )
    op.alter_column('assessments', 'status', server_default=None)

    _adopt_unassigned()
    op.execute(
        "UPDATE assessments a SET subject_id = e.subject_id FROM enrollments e "
        "WHERE e.id = a.enrollment_id AND a.subject_id <> e.subject_id"
    )

    op.alter_column('assessments', 'enrollment_id', nullable=False)
    op.alter_column('assessments', 'date', nullable=True)
    op.create_check_constraint(
        'ck_assessments_date_when_done', 'assessments', "(status = 'done') = (date IS NOT NULL)"
    )


def downgrade() -> None:
    raise NotImplementedError('This migration only goes forward; restore a backup instead.')
