"""lesson keys

Gives every library and enrollment lesson a key that stays with it when lessons take
other numbers. A library lesson's key follows from its curriculum and number, which is
also the key of a lesson that only a count gives. An enrollment's lesson is linked to the
library lesson of the same number and name, then of the same name, and, when no name
shows that the library has been renumbered since the copy was made, of the same number.
Any other gets a key of its own.

Forward-only: restore a backup to go back.

Revision ID: f2a3b4c5d6e7
Revises: e1f2a3b4c5d6
Create Date: 2026-12-27 09:00:00.000000

"""
import uuid
from collections import Counter
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f2a3b4c5d6e7'
down_revision: Union[str, None] = 'e1f2a3b4c5d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table(name: str, owner: str) -> sa.TableClause:
    return sa.table(
        name,
        sa.column('id', sa.Uuid()),
        sa.column(owner, sa.Uuid()),
        sa.column('number', sa.Integer()),
        sa.column('name', sa.String()),
        sa.column('key', sa.Uuid()),
    )


library = _table('curriculum_lessons', 'curriculum_id')
copies = _table('enrollment_lessons', 'enrollment_id')
enrollments = sa.table(
    'enrollments',
    sa.column('id', sa.Uuid()),
    sa.column('curriculum_id', sa.Uuid()),
    sa.column('lesson_count', sa.Integer()),
)
curricula = sa.table(
    'curricula', sa.column('id', sa.Uuid()), sa.column('lesson_count', sa.Integer())
)


def _match(rows: list, sources: dict, count: int, curriculum_id: uuid.UUID) -> dict:
    """The key of each of one enrollment's lesson rows, by row id. `sources` holds the
    name of each library lesson by number."""
    found: dict = {}
    for row in rows:
        if sources.get(row.number) == row.name:
            found[row.id] = row.number
    taken = set(found.values())
    library_names = Counter(name for number, name in sources.items() if number not in taken)
    own_names = Counter(row.name for row in rows if row.id not in found)
    by_name = {
        name: number
        for number, name in sources.items()
        if number not in taken and library_names[name] == 1
    }
    moved = False
    for row in rows:
        if row.id not in found and own_names[row.name] == 1 and row.name in by_name:
            found[row.id] = by_name[row.name]
            moved = moved or found[row.id] != row.number
    if not moved:
        taken = set(found.values())
        for row in rows:
            numbered = row.number in sources or 1 <= row.number <= count
            if row.id not in found and numbered and row.number not in taken:
                found[row.id] = row.number
    return {
        row.id: uuid.uuid5(curriculum_id, str(found[row.id])) if row.id in found else uuid.uuid4()
        for row in rows
    }


def upgrade() -> None:
    bind = op.get_bind()
    for table in ('curriculum_lessons', 'enrollment_lessons'):
        op.add_column(table, sa.Column('key', sa.Uuid(), nullable=True))

    sources: dict = {}
    for row in bind.execute(sa.select(library)).all():
        sources.setdefault(row.curriculum_id, {})[row.number] = row.name
        bind.execute(
            library.update()
            .where(library.c.id == row.id)
            .values(key=uuid.uuid5(row.curriculum_id, str(row.number)))
        )

    rows: dict = {}
    for row in bind.execute(sa.select(copies)).all():
        rows.setdefault(row.enrollment_id, []).append(row)
    counts = dict(bind.execute(sa.select(curricula.c.id, curricula.c.lesson_count)).all())
    for enrollment in bind.execute(sa.select(enrollments)).all():
        keys = _match(
            rows.get(enrollment.id, []),
            sources.get(enrollment.curriculum_id, {}),
            counts.get(enrollment.curriculum_id) or 0,
            enrollment.curriculum_id,
        )
        for row_id, key in keys.items():
            bind.execute(copies.update().where(copies.c.id == row_id).values(key=key))

    for table in ('curriculum_lessons', 'enrollment_lessons'):
        op.alter_column(table, 'key', nullable=False)
    op.create_unique_constraint(
        'uq_curriculum_lesson_key', 'curriculum_lessons', ['curriculum_id', 'key']
    )
    op.create_unique_constraint(
        'uq_enrollment_lesson_key', 'enrollment_lessons', ['enrollment_id', 'key']
    )
