"""Links the lessons of existing copies to the library lessons they were made from."""

from __future__ import annotations

import uuid

from sqlalchemy import text

from tests.migrations import upgraded_database

IDS = {
    name: str(uuid.uuid4())
    for name in ("family", "student", "subject", "curriculum", "enrollment")
}

SEED = """
INSERT INTO families (id, name, created_at, updated_at) VALUES (:family, 'F', now(), now());
INSERT INTO students (id, family_id, name, active, created_at, updated_at)
  VALUES (:student, :family, 'Ann', true, now(), now());
INSERT INTO subjects (id, family_id, name, active, created_at, updated_at)
  VALUES (:subject, :family, 'Math', true, now(), now());
INSERT INTO curricula
  (id, family_id, subject_id, archived, name, tracking, created_at, updated_at)
  VALUES (:curriculum, :family, :subject, false, 'C', 'lessons', now(), now());
INSERT INTO enrollments
  (id, student_id, curriculum_id, subject_id, copied_at, status, name, tracking,
   created_at, updated_at)
  VALUES (:enrollment, :student, :curriculum, :subject, now(), 'active', 'C', 'lessons',
   now(), now());
INSERT INTO curriculum_lessons (id, curriculum_id, number, name, created_at, updated_at)
  SELECT gen_random_uuid(), :curriculum, n, name, now(), now()
  FROM (VALUES (1, 'Zero'), (2, 'Alpha'), (3, 'Bravo'), (4, 'Delta')) AS l(n, name);
INSERT INTO enrollment_lessons (id, enrollment_id, number, name, created_at, updated_at)
  SELECT gen_random_uuid(), :enrollment, n, name, now(), now()
  FROM (VALUES (1, 'Alpha'), (2, 'Bravo'), (3, 'Own'), (4, 'Delta')) AS l(n, name);
INSERT INTO lesson_progress (id, enrollment_id, number, status, created_at, updated_at)
  VALUES (gen_random_uuid(), :enrollment, 1, 'completed', now(), now())
"""


def test_a_renumbered_library_is_matched_by_name_and_nothing_is_lost():
    with upgraded_database("e1f2a3b4c5d6", "f2a3b4c5d6e7", SEED, IDS) as conn:
        linked = dict(
            conn.execute(
                text(
                    "SELECT e.name, l.name FROM enrollment_lessons e "
                    "LEFT JOIN curriculum_lessons l ON l.key = e.key"
                )
            ).all()
        )
        assert linked == {"Alpha": "Alpha", "Bravo": "Bravo", "Delta": "Delta", "Own": None}
        assert conn.execute(text("SELECT number FROM lesson_progress")).scalar() == 1
