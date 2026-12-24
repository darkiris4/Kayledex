"""curriculum library, enrollments and lesson progress

Replaces courses, per-course curricula and lessons with a family curriculum library,
enrollments holding their own copy of a curriculum, and lesson progress on the
enrollment. School days belong to the student, so deleting a school year keeps them.

Each curriculum of a course becomes a library entry (one per subject, name and
publisher) and an enrollment. A course without a curriculum, or with several and work
recorded against the course itself, becomes a "no fixed end" entry named after the
course. Lesson references on assessments and activities become an enrollment and a
lesson number.

Forward-only: restore a backup to go back.

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-12-24 09:00:00.000000

"""
import uuid
from datetime import date, datetime, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'd4e5f6a7b8c9'
down_revision: Union[str, None] = 'c3d4e5f6a7b8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


tracking_method = postgresql.ENUM('lessons', 'goal', 'open', name='tracking_method', create_type=False)
enrollment_status = postgresql.ENUM(
    'planned', 'active', 'paused', 'completed', 'set_aside', name='enrollment_status', create_type=False
)
lesson_status = postgresql.ENUM(
    'not_started', 'in_progress', 'completed', 'mastered', 'skipped', 'excused',
    name='lesson_status', create_type=False,
)
# The largest lesson number and duration the API accepts.
MAX_LESSON_VALUE = 100_000


def _key_columns():
    return (
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('id'),
    )


def _structure_columns():
    return (
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('publisher', sa.String(length=200), nullable=True),
        sa.Column('grade_level', sa.String(length=50), nullable=True),
        sa.Column('description', sa.String(length=1000), nullable=True),
        sa.Column('tracking', tracking_method, nullable=False),
        sa.Column('lesson_count', sa.Integer(), nullable=True),
        sa.Column('goal_hours', sa.Numeric(precision=7, scale=2), nullable=True),
    )


def _lesson_columns():
    return (
        sa.Column('number', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('unit', sa.String(length=200), nullable=True),
        sa.Column('description', sa.String(length=1000), nullable=True),
        sa.Column('estimated_minutes', sa.Integer(), nullable=True),
        sa.Column('assignment_templates', sa.JSON(), nullable=True),
    )


def _create_tables() -> dict[str, sa.Table]:
    created = [
        op.create_table(
            'curricula',
            sa.Column('family_id', sa.Uuid(), nullable=False),
            sa.Column('subject_id', sa.Uuid(), nullable=False),
            sa.Column('archived', sa.Boolean(), nullable=False),
            *_structure_columns(),
            *_key_columns(),
            sa.ForeignKeyConstraint(['family_id'], ['families.id']),
            sa.ForeignKeyConstraint(['subject_id'], ['subjects.id']),
        ),
        op.create_table(
            'curriculum_lessons',
            sa.Column('curriculum_id', sa.Uuid(), nullable=False),
            *_lesson_columns(),
            *_key_columns(),
            sa.ForeignKeyConstraint(['curriculum_id'], ['curricula.id']),
            sa.UniqueConstraint('curriculum_id', 'number', name='uq_curriculum_lesson_number'),
        ),
        op.create_table(
            'enrollments',
            sa.Column('student_id', sa.Uuid(), nullable=False),
            sa.Column('curriculum_id', sa.Uuid(), nullable=False),
            sa.Column('subject_id', sa.Uuid(), nullable=False),
            sa.Column('copied_at', sa.DateTime(timezone=True), nullable=False),
            sa.Column('status', enrollment_status, nullable=False),
            sa.Column('started_date', sa.Date(), nullable=True),
            sa.Column('completed_date', sa.Date(), nullable=True),
            sa.Column('planned_end_date', sa.Date(), nullable=True),
            sa.Column('end_reason', sa.String(length=500), nullable=True),
            sa.Column('predecessor_id', sa.Uuid(), nullable=True),
            sa.Column('course_title', sa.String(length=200), nullable=True),
            *_structure_columns(),
            *_key_columns(),
            sa.ForeignKeyConstraint(['student_id'], ['students.id']),
            sa.ForeignKeyConstraint(['curriculum_id'], ['curricula.id']),
            sa.ForeignKeyConstraint(['subject_id'], ['subjects.id']),
            sa.ForeignKeyConstraint(['predecessor_id'], ['enrollments.id'], ondelete='SET NULL'),
        ),
        op.create_table(
            'enrollment_lessons',
            sa.Column('enrollment_id', sa.Uuid(), nullable=False),
            sa.Column('notes', sa.String(length=2000), nullable=True),
            *_lesson_columns(),
            *_key_columns(),
            sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id']),
            sa.UniqueConstraint('enrollment_id', 'number', name='uq_enrollment_lesson_number'),
        ),
        op.create_table(
            'lesson_progress',
            sa.Column('enrollment_id', sa.Uuid(), nullable=False),
            sa.Column('number', sa.Integer(), nullable=False),
            sa.Column('status', lesson_status, nullable=False),
            sa.Column('completed_date', sa.Date(), nullable=True),
            sa.Column('reason', sa.String(length=500), nullable=True),
            *_key_columns(),
            sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id']),
            sa.UniqueConstraint('enrollment_id', 'number', name='uq_lesson_progress_number'),
        ),
        op.create_table(
            'enrollment_status_events',
            sa.Column('enrollment_id', sa.Uuid(), nullable=False),
            sa.Column('status', enrollment_status, nullable=False),
            sa.Column('date', sa.Date(), nullable=False),
            sa.Column('reason', sa.String(length=500), nullable=True),
            *_key_columns(),
            sa.ForeignKeyConstraint(['enrollment_id'], ['enrollments.id']),
        ),
    ]
    for table, column in [
        ('curricula', 'family_id'),
        ('curricula', 'subject_id'),
        ('enrollments', 'student_id'),
        ('enrollments', 'curriculum_id'),
        ('enrollments', 'subject_id'),
        ('enrollment_status_events', 'enrollment_id'),
    ]:
        op.create_index(f'ix_{table}_{column}', table, [column])
    return {table.name: table for table in created}


def _rows(bind, query: str) -> list[dict]:
    return [dict(row) for row in bind.execute(sa.text(query)).mappings()]


def _lesson_numbers(lessons: list[dict]) -> dict[uuid.UUID, int]:
    """Numbers stay as entered. A lesson without a usable one, or repeating another's,
    takes the next number after the highest in its curriculum."""
    numbers: dict[uuid.UUID, int] = {}
    used: set[int] = set()
    unnumbered = []
    for lesson in lessons:
        number = lesson['number']
        if number is not None and 0 < number <= MAX_LESSON_VALUE and number not in used:
            used.add(number)
            numbers[lesson['id']] = number
        else:
            unnumbered.append(lesson)
    following = max(used, default=0)
    for lesson in unnumbered:
        following += 1
        numbers[lesson['id']] = following
    return numbers


def _definition(lesson: dict, number: int) -> dict:
    minutes = lesson['expected_duration_minutes']
    # A duration the API would refuse to read back is dropped.
    if minutes is not None and not 0 <= minutes <= MAX_LESSON_VALUE:
        minutes = None
    return {
        'number': number,
        'name': lesson['name'],
        'unit': None,
        'description': lesson['description'],
        'estimated_minutes': minutes,
        'assignment_templates': sa.null(),
    }


def upgrade() -> None:
    bind = op.get_bind()
    now = datetime.now(timezone.utc)
    today = date.today()

    courses = _rows(
        bind,
        """
        SELECT c.*, y.student_id, y.start_date AS year_start, y.end_date AS year_end,
               s.family_id
        FROM courses c
        JOIN school_years y ON y.id = c.school_year_id
        JOIN students s ON s.id = y.student_id
        ORDER BY y.start_date, c.created_at, c.id
        """,
    )
    curricula = _rows(bind, "SELECT * FROM curricula ORDER BY created_at, id")
    lessons = _rows(bind, "SELECT * FROM lessons ORDER BY number NULLS LAST, created_at, id")
    links = {
        table: _rows(
            bind,
            f"SELECT id, course_id, curriculum_id, lesson_id FROM {table} "
            "WHERE course_id IS NOT NULL OR curriculum_id IS NOT NULL OR lesson_id IS NOT NULL",
        )
        for table in ('assessments', 'instruction_records')
    }

    # School days belong to the student.
    op.add_column('school_days', sa.Column('student_id', sa.Uuid(), nullable=True))
    op.execute(
        "UPDATE school_days d SET student_id = y.student_id "
        "FROM school_years y WHERE y.id = d.school_year_id"
    )
    op.alter_column('school_days', 'student_id', nullable=False)
    op.alter_column('school_days', 'school_year_id', nullable=True)
    op.create_foreign_key(
        'school_days_student_id_fkey', 'school_days', 'students', ['student_id'], ['id']
    )
    op.drop_constraint('school_days_school_year_id_fkey', 'school_days', type_='foreignkey')
    op.create_foreign_key(
        'school_days_school_year_id_fkey',
        'school_days',
        'school_years',
        ['school_year_id'],
        ['id'],
        ondelete='SET NULL',
    )
    op.create_index('ix_school_days_student_id_date', 'school_days', ['student_id', 'date'])

    # Remove the old course model; its rows are held above.
    for table in ('assessments', 'instruction_records'):
        for column in ('course_id', 'curriculum_id', 'lesson_id'):
            op.drop_column(table, column)
    op.drop_table('lessons')
    op.drop_table('curricula')
    op.drop_table('courses')
    op.execute("DROP TYPE lesson_status")

    for enum_type in (tracking_method, enrollment_status, lesson_status):
        enum_type.create(bind)
    tables = _create_tables()
    for table in ('assessments', 'instruction_records'):
        op.add_column(table, sa.Column('enrollment_id', sa.Uuid(), nullable=True))
        op.add_column(table, sa.Column('lesson_number', sa.Integer(), nullable=True))
        op.create_foreign_key(
            f'{table}_enrollment_id_fkey', table, 'enrollments', ['enrollment_id'], ['id']
        )
        op.create_index(f'ix_{table}_enrollment_id', table, ['enrollment_id'])

    curricula_of: dict[uuid.UUID, list[dict]] = {}
    for curriculum in curricula:
        curricula_of.setdefault(curriculum['course_id'], []).append(curriculum)
    lessons_of: dict[uuid.UUID, list[dict]] = {}
    for lesson in lessons:
        lessons_of.setdefault(lesson['curriculum_id'], []).append(lesson)
    numbers: dict[uuid.UUID, int] = {}
    for group in lessons_of.values():
        numbers.update(_lesson_numbers(group))
    with_course_level_work = {
        row['course_id']
        for rows in links.values()
        for row in rows
        if row['course_id'] and not row['curriculum_id'] and not row['lesson_id']
    }

    # One source for each enrollment to be made: a curriculum, or a course standing in
    # for one.
    sources = []
    for course in courses:
        own = curricula_of.get(course['id'], [])
        for curriculum in own:
            sources.append(
                {'course': course, 'curriculum': curriculum, 'tracking': 'lessons'}
            )
        if not own or (len(own) > 1 and course['id'] in with_course_level_work):
            sources.append({'course': course, 'curriculum': None, 'tracking': 'open'})

    library: dict[tuple, list[dict]] = {}
    for source in sources:
        course, curriculum = source['course'], source['curriculum']
        source['name'] = curriculum['name'] if curriculum else course['name']
        source['publisher'] = curriculum['publisher'] if curriculum else None
        source['description'] = curriculum['description'] if curriculum else None
        source['lessons'] = lessons_of.get(curriculum['id'], []) if curriculum else []
        key = (
            course['family_id'],
            course['subject_id'],
            source['name'].strip().lower(),
            (source['publisher'] or '').strip().lower(),
            source['tracking'],
        )
        library.setdefault(key, []).append(source)

    for group in library.values():
        # The fullest copy, and of equals the latest, is the library's template.
        template = max(group, key=lambda s: (len(s['lessons']), s['course']['year_start']))
        entry_id = uuid.uuid4()
        origin = template['curriculum'] or template['course']
        structure = {
            'name': template['name'],
            'publisher': template['publisher'],
            'grade_level': None,
            'description': template['description']
            or next((s['description'] for s in group if s['description']), None),
            'tracking': template['tracking'],
            'lesson_count': None,
            'goal_hours': None,
        }
        op.bulk_insert(
            tables['curricula'],
            [{
                'id': entry_id,
                'family_id': template['course']['family_id'],
                'subject_id': template['course']['subject_id'],
                'archived': False,
                'created_at': origin['created_at'],
                'updated_at': origin['updated_at'],
                **structure,
            }],
        )
        for lesson in template['lessons']:
            op.bulk_insert(
                tables['curriculum_lessons'],
                [{
                    'id': uuid.uuid4(),
                    'curriculum_id': entry_id,
                    'created_at': lesson['created_at'],
                    'updated_at': lesson['updated_at'],
                    **_definition(lesson, numbers[lesson['id']]),
                }],
            )
        for source in group:
            source['library_id'] = entry_id

    by_curriculum: dict[uuid.UUID, uuid.UUID] = {}
    by_course: dict[uuid.UUID, uuid.UUID] = {}
    by_lesson: dict[uuid.UUID, tuple[uuid.UUID, int]] = {}
    for source in sources:
        course, curriculum = source['course'], source['curriculum']
        origin = curriculum or course
        enrollment_id = uuid.uuid4()
        started = (curriculum and curriculum['start_date']) or course['year_start']
        reason = None
        if course['year_end'] < today:
            status, status_date = 'paused', max(course['year_end'], started)
            reason = 'School year ended'
        elif course['year_start'] > today:
            status, status_date = 'planned', started
        else:
            status, status_date = 'active', started

        op.bulk_insert(
            tables['enrollments'],
            [{
                'id': enrollment_id,
                'student_id': course['student_id'],
                'curriculum_id': source['library_id'],
                'subject_id': course['subject_id'],
                'copied_at': now,
                'status': status,
                'started_date': started,
                'completed_date': None,
                'planned_end_date': curriculum['end_date'] if curriculum else None,
                'end_reason': reason,
                'predecessor_id': None,
                'course_title': course['name'],
                'name': source['name'],
                'publisher': source['publisher'],
                'grade_level': None,
                'description': source['description'],
                'tracking': source['tracking'],
                'lesson_count': None,
                'goal_hours': None,
                'created_at': origin['created_at'],
                'updated_at': origin['updated_at'],
            }],
        )
        op.bulk_insert(
            tables['enrollment_status_events'],
            [{
                'id': uuid.uuid4(),
                'enrollment_id': enrollment_id,
                'status': status,
                'date': status_date,
                'reason': reason,
                'created_at': now,
                'updated_at': now,
            }],
        )

        for lesson in source['lessons']:
            number = numbers[lesson['id']]
            stamps = {'created_at': lesson['created_at'], 'updated_at': lesson['updated_at']}
            op.bulk_insert(
                tables['enrollment_lessons'],
                [{
                    'id': uuid.uuid4(),
                    'enrollment_id': enrollment_id,
                    'notes': lesson['notes'],
                    **stamps,
                    **_definition(lesson, number),
                }],
            )
            if lesson['completion_status'] != 'not_started':
                done = lesson['completion_status'] == 'complete'
                op.bulk_insert(
                    tables['lesson_progress'],
                    [{
                        'id': uuid.uuid4(),
                        'enrollment_id': enrollment_id,
                        'number': number,
                        'status': 'completed' if done else 'in_progress',
                        'completed_date': lesson['completed_date'] if done else None,
                        'reason': None,
                        **stamps,
                    }],
                )
            by_lesson[lesson['id']] = (enrollment_id, number)

        if curriculum:
            by_curriculum[curriculum['id']] = enrollment_id
        # Work recorded against the course alone goes to its stand-in where there is
        # one, and otherwise to its only curriculum.
        if curriculum is None or course['id'] not in by_course:
            by_course[course['id']] = enrollment_id

    for table, rows in links.items():
        update = sa.text(
            f"UPDATE {table} SET enrollment_id = :enrollment_id, lesson_number = :number "
            "WHERE id = :id"
        )
        for row in rows:
            if row['lesson_id']:
                enrollment_id, number = by_lesson[row['lesson_id']]
            else:
                number = None
                enrollment_id = by_curriculum.get(row['curriculum_id']) or by_course.get(
                    row['course_id']
                )
            bind.execute(
                update, {'enrollment_id': enrollment_id, 'number': number, 'id': row['id']}
            )


def downgrade() -> None:
    raise NotImplementedError('This migration only goes forward; restore a backup instead.')
