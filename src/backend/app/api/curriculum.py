import csv
import uuid
from collections import Counter

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.curriculum import lesson_csv
from app.curriculum.completion import lesson_state
from app.curriculum.enrollments import apply_library, structure_snapshot
from app.curriculum.structure import (
    counted_key,
    default_lesson_name,
    lesson_keys,
    lesson_numbers,
    progress_of,
)
from app.models import (
    Curriculum,
    CurriculumLesson,
    Enrollment,
    EnrollmentStatus,
    Family,
    Student,
    Subject,
    TrackingMethod,
)
from app.schemas.curriculum import (
    AffectedEnrollment,
    ApplyRequest,
    CurriculumCreate,
    CurriculumDeleteResult,
    CurriculumRead,
    CurriculumUpdate,
    CurriculumUpdateResult,
    LessonDefinition,
    LessonListRequest,
)

router = APIRouter(prefix="/api/curricula", tags=["curricula"])

# Fields that may be cleared by sending null; a null for any other is ignored.
NULLABLE_FIELDS = {"publisher", "grade_level", "description", "lesson_count", "goal_hours"}


def _get(curriculum_id: uuid.UUID, db: Session) -> Curriculum:
    curriculum = db.get(Curriculum, curriculum_id)
    if not curriculum:
        raise HTTPException(404, "Curriculum not found")
    return curriculum


def _check_subject(subject_id: uuid.UUID, family_id: uuid.UUID, db: Session) -> None:
    subject = db.get(Subject, subject_id)
    if not subject or subject.family_id != family_id:
        raise HTTPException(422, "The subject does not belong to this family")


def _is_in_use(curriculum: Curriculum, db: Session) -> bool:
    return (
        db.scalar(select(Enrollment.id).where(Enrollment.curriculum_id == curriculum.id).limit(1))
        is not None
    )


def _to_read(curriculum: Curriculum, db: Session) -> CurriculumRead:
    return CurriculumRead(
        **{
            field: getattr(curriculum, field)
            for field in CurriculumRead.model_fields
            if field not in ("lessons_total", "in_use", "lessons")
        },
        lessons_total=len(lesson_numbers(curriculum)),
        in_use=_is_in_use(curriculum, db),
        lessons=[
            LessonDefinition.model_validate(lesson)
            for lesson in sorted(curriculum.lessons, key=lambda lesson: lesson.number)
        ],
    )


def _numbered(definitions: list[LessonDefinition]) -> list[dict]:
    lessons: list[dict] = []
    seen: set[int] = set()
    previous = 0
    for definition in definitions:
        data = definition.model_dump(mode="json")
        number = data["number"] or previous + 1
        if number in seen:
            raise HTTPException(422, f"Lesson {number} appears twice")
        seen.add(number)
        previous = number
        data["number"] = number
        data["key"] = definition.key
        data["name"] = data["name"] or default_lesson_name(number)
        lessons.append(data)
    return lessons


def _identify(
    before: dict[int, tuple[str, uuid.UUID]], wanted: list[dict], counted: bool
) -> None:
    """Gives each wanted lesson the key of the lesson it is, or a new one. `before` holds
    the name and key of each present lesson by number. A list that carries keys is taken
    at its word. Without them lessons are matched by name, and by number only where
    nothing shows that any lesson has moved, or where a count was all there was."""
    keys = [data["key"] for data in wanted if data["key"] is not None]
    if len(keys) != len(set(keys)):
        raise HTTPException(422, "Two lessons have the same key. Clear it on the new one.")
    known = {key for _, key in before.values()}
    found: dict[int, uuid.UUID] = {}

    if known & set(keys):
        found = {data["number"]: data["key"] for data in wanted if data["key"] in known}
    elif counted:
        found = {
            data["number"]: before[data["number"]][1]
            for data in wanted
            if data["number"] in before
        }
    else:
        for data in wanted:
            old = before.get(data["number"])
            if old and old[0] == data["name"]:
                found[data["number"]] = old[1]
        claimed = set(found.values())
        old_names = Counter(name for name, key in before.values() if key not in claimed)
        new_names = Counter(data["name"] for data in wanted if data["number"] not in found)
        by_name = {
            name: (number, key)
            for number, (name, key) in before.items()
            if key not in claimed and old_names[name] == 1
        }
        moved = False
        for data in wanted:
            name = data["name"]
            if data["number"] not in found and new_names[name] == 1 and name in by_name:
                number, found[data["number"]] = by_name[name]
                moved = moved or number != data["number"]
        if not moved and len(before) == len(wanted):
            claimed = set(found.values())
            for data in wanted:
                old = before.get(data["number"])
                if data["number"] not in found and old and old[1] not in claimed:
                    found[data["number"]] = old[1]

    for data in wanted:
        data["key"] = found.get(data["number"]) or uuid.uuid4()


def _present_lessons(curriculum: Curriculum) -> dict[int, tuple[str, uuid.UUID]]:
    names = {lesson.number: lesson.name for lesson in curriculum.lessons}
    return {
        number: (names.get(number, default_lesson_name(number)), key)
        for number, key in lesson_keys(curriculum, curriculum.id).items()
        if key is not None
    }


def _replace_lessons(
    curriculum: Curriculum,
    definitions: list[LessonDefinition],
    before: dict[int, tuple[str, uuid.UUID]],
    db: Session,
) -> None:
    wanted = _numbered(definitions)
    _identify(before, wanted, counted=not curriculum.lessons)
    existing = {lesson.key: lesson for lesson in curriculum.lessons}
    kept = {data["key"] for data in wanted}
    for key, lesson in existing.items():
        if key not in kept:
            curriculum.lessons.remove(lesson)
    db.flush()
    # Numbers are unique within a curriculum, so rows pass through unused ones.
    for lesson in curriculum.lessons:
        lesson.number = -lesson.number
    db.flush()
    for data in wanted:
        lesson = existing.get(data["key"])
        if lesson is None:
            curriculum.lessons.append(CurriculumLesson(**data))
        else:
            for field, value in data.items():
                setattr(lesson, field, value)
    db.flush()


@router.get("", response_model=list[CurriculumRead])
def list_curricula(
    family_id: uuid.UUID | None = None,
    include_archived: bool = False,
    db: Session = Depends(get_db),
):
    query = db.query(Curriculum)
    if family_id is not None:
        query = query.filter(Curriculum.family_id == family_id)
    if not include_archived:
        query = query.filter(Curriculum.archived.is_(False))
    return [_to_read(c, db) for c in query.order_by(Curriculum.name, Curriculum.id).all()]


@router.post("", response_model=CurriculumRead, status_code=201)
def create_curriculum(payload: CurriculumCreate, db: Session = Depends(get_db)):
    if not db.get(Family, payload.family_id):
        raise HTTPException(404, "Family not found")
    _check_subject(payload.subject_id, payload.family_id, db)
    curriculum = Curriculum(**payload.model_dump(exclude={"lessons"}))
    if payload.lessons:
        # A new entry's lessons are its own, whatever keys an imported list carries.
        curriculum.lessons = [
            CurriculumLesson(**{**data, "key": uuid.uuid4()})
            for data in _numbered(payload.lessons)
        ]
    if curriculum.tracking != TrackingMethod.lessons:
        curriculum.lesson_count = None
    db.add(curriculum)
    db.commit()
    return _to_read(curriculum, db)


@router.post("/parse-lessons", response_model=list[LessonDefinition])
def parse_lessons(payload: LessonListRequest):
    """Reads a pasted or imported lesson list without saving anything."""
    try:
        return [LessonDefinition(**lesson) for lesson in lesson_csv.read_lessons(payload.text)]
    except (ValueError, csv.Error) as error:
        raise HTTPException(422, str(error).split("\n")[0]) from error


@router.get("/{curriculum_id}", response_model=CurriculumRead)
def get_curriculum(curriculum_id: uuid.UUID, db: Session = Depends(get_db)):
    return _to_read(_get(curriculum_id, db), db)


@router.get("/{curriculum_id}/csv")
def export_lessons(curriculum_id: uuid.UUID, db: Session = Depends(get_db)):
    curriculum = _get(curriculum_id, db)
    rows = {
        lesson.number: LessonDefinition.model_validate(lesson).model_dump(mode="json")
        for lesson in curriculum.lessons
    }
    lessons = [
        rows.get(number)
        or {
            "number": number,
            "name": default_lesson_name(number),
            "key": counted_key(curriculum.id, number),
        }
        for number in lesson_numbers(curriculum)
    ]
    return Response(
        content=lesson_csv.write_csv(lessons).encode("utf-8"),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="curriculum-lessons.csv"'},
    )


@router.patch("/{curriculum_id}", response_model=CurriculumUpdateResult)
def update_curriculum(
    curriculum_id: uuid.UUID, payload: CurriculumUpdate, db: Session = Depends(get_db)
):
    curriculum = _get(curriculum_id, db)
    before = structure_snapshot(curriculum)
    present = _present_lessons(curriculum)
    updates = {
        key: getattr(payload, key)
        for key in payload.model_fields_set
        if key != "lessons" and (getattr(payload, key) is not None or key in NULLABLE_FIELDS)
    }
    if "subject_id" in updates:
        _check_subject(updates["subject_id"], curriculum.family_id, db)
    for key, value in updates.items():
        setattr(curriculum, key, value)
    if payload.lessons is not None:
        _replace_lessons(curriculum, payload.lessons, present, db)
    if curriculum.tracking != TrackingMethod.lessons:
        curriculum.lesson_count = None
    db.commit()

    after = structure_snapshot(curriculum)
    affected: list[AffectedEnrollment] = []
    if after != before:
        rows = db.execute(
            select(Enrollment, Student)
            .join(Student, Enrollment.student_id == Student.id)
            .where(
                Enrollment.curriculum_id == curriculum.id,
                Enrollment.status == EnrollmentStatus.active,
            )
            .order_by(Student.name)
        ).all()
        affected = [
            AffectedEnrollment(id=e.id, student_id=s.id, student_name=s.name)
            for e, s in rows
            if structure_snapshot(e) != after
        ]
    return CurriculumUpdateResult(
        **_to_read(curriculum, db).model_dump(), out_of_date_enrollments=affected
    )


@router.post("/{curriculum_id}/apply", status_code=204)
def apply_to_enrollments(
    curriculum_id: uuid.UUID, payload: ApplyRequest, db: Session = Depends(get_db)
):
    """Copies the library's structure onto the named enrollments of this curriculum."""
    curriculum = _get(curriculum_id, db)
    for enrollment_id in payload.enrollment_ids:
        enrollment = db.get(Enrollment, enrollment_id)
        if not enrollment or enrollment.curriculum_id != curriculum.id:
            raise HTTPException(422, "The enrollment does not use this curriculum")
        # A new order or new names are no new evidence, so a dismissed completion
        # review stays dismissed unless the progress differs.
        dismissed = enrollment.review_dismissed == lesson_state(enrollment)
        progress = progress_of(enrollment)
        apply_library(enrollment, curriculum, db)
        after = progress_of(enrollment)
        if dismissed and (progress.total, progress.completed) == (after.total, after.completed):
            enrollment.review_dismissed = lesson_state(enrollment)
    db.commit()


@router.delete("/{curriculum_id}", response_model=CurriculumDeleteResult)
def delete_curriculum(curriculum_id: uuid.UUID, db: Session = Depends(get_db)):
    """Removes an unused entry. One that an enrollment was made from is archived."""
    curriculum = _get(curriculum_id, db)
    archived = _is_in_use(curriculum, db)
    if archived:
        curriculum.archived = True
    else:
        db.delete(curriculum)
    db.commit()
    return CurriculumDeleteResult(archived=archived)
