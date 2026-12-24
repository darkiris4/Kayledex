import csv
import uuid

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.curriculum import lesson_csv
from app.curriculum.enrollments import apply_library, structure_snapshot
from app.curriculum.structure import default_lesson_name, lesson_numbers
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
        lessons=[LessonDefinition.model_validate(lesson) for lesson in curriculum.lessons],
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
        data["name"] = data["name"] or default_lesson_name(number)
        lessons.append(data)
    return lessons


def _replace_lessons(
    curriculum: Curriculum, definitions: list[LessonDefinition], db: Session
) -> None:
    existing = {lesson.number: lesson for lesson in curriculum.lessons}
    wanted = {data["number"]: data for data in _numbered(definitions)}
    for number, lesson in existing.items():
        if number not in wanted:
            curriculum.lessons.remove(lesson)
    for number, data in wanted.items():
        if number in existing:
            for key, value in data.items():
                setattr(existing[number], key, value)
        else:
            curriculum.lessons.append(CurriculumLesson(**data))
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
        curriculum.lessons = [CurriculumLesson(**data) for data in _numbered(payload.lessons)]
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
        rows.get(number, {"number": number, "name": default_lesson_name(number)})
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
        _replace_lessons(curriculum, payload.lessons, db)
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
        apply_library(enrollment, curriculum, db)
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
