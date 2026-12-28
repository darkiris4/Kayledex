import uuid
from datetime import date as date_type

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.school_day import get_or_create_school_day
from app.core.attendance import ATTENDANCE_STATUSES
from app.core.db import get_db
from app.core.grading import active_scale, grade_of
from app.curriculum.completion import (
    evidence,
    lesson_state,
    outstanding_numbers,
    review_due,
)
from app.curriculum.enrollments import (
    linked_lesson_numbers,
    minutes_logged,
    add_lesson_rows,
    new_enrollment,
    renumber_lessons,
)
from app.curriculum.pace import projected_finish
from app.curriculum.structure import (
    DONE_STATUSES,
    default_lesson_name,
    lesson_keys,
    lesson_numbers,
    progress_of,
)
from app.models import (
    Assessment,
    CourseRecord,
    Curriculum,
    Enrollment,
    EnrollmentLesson,
    EnrollmentStatus,
    EnrollmentStatusEvent,
    GradeScale,
    InstructionRecord,
    LessonProgress,
    LessonStatus,
    SchoolDay,
    Settings,
    Student,
)
from app.schemas.enrollment import (
    CompleteThroughRequest,
    EnrollmentActivityRead,
    EnrollmentCreate,
    EnrollmentLessonCreate,
    EnrollmentLessonRead,
    EnrollmentLessonUpdate,
    EnrollmentRead,
    EnrollmentUpdate,
    ExcuseRangeRequest,
    LessonOrderRequest,
    StatusEventRead,
)

router = APIRouter(prefix="/api/enrollments", tags=["enrollments"])

DEFAULT_HOURS_PER_CREDIT = 120
ENDED_STATUSES = (EnrollmentStatus.paused, EnrollmentStatus.completed, EnrollmentStatus.set_aside)
DEFINITION_FIELDS = ("name", "unit", "description", "estimated_minutes", "notes")


def _get(enrollment_id: uuid.UUID, db: Session) -> Enrollment:
    enrollment = db.get(Enrollment, enrollment_id)
    if not enrollment:
        raise HTTPException(404, "Enrollment not found")
    return enrollment


def _credit(enrollment: Enrollment, db: Session) -> dict:
    record = db.scalar(select(CourseRecord).where(CourseRecord.enrollment_id == enrollment.id))
    version = record.official if record else None
    if version is None or version.credit is None:
        return {"credit": None, "credit_hours": None}
    per_credit = db.scalar(
        select(Settings.hours_per_credit)
        .join(Student, Student.family_id == Settings.family_id)
        .where(Student.id == enrollment.student_id)
    )
    credit = float(version.credit)
    return {"credit": credit, "credit_hours": round(credit * (per_credit or DEFAULT_HOURS_PER_CREDIT), 2)}


def _pace(enrollment: Enrollment, minutes: int, db: Session) -> dict:
    shown = db.scalar(
        select(Settings.pace_shown)
        .join(Student, Student.family_id == Settings.family_id)
        .where(Student.id == enrollment.student_id)
    )
    shown = shown is None or shown
    return {
        "pace_shown": shown,
        "projected_date": projected_finish(enrollment, minutes, db) if shown else None,
    }


def _to_read(
    enrollment: Enrollment, db: Session, scale: GradeScale | None = None
) -> EnrollmentRead:
    progress = progress_of(enrollment)
    assignments = db.scalars(
        select(Assessment).where(Assessment.enrollment_id == enrollment.id)
    ).all()
    grade = grade_of(assignments, scale or active_scale(enrollment.student_id, db))
    minutes = minutes_logged(enrollment.id, db)
    derived = {
        "lessons_total": progress.total,
        "lessons_completed": progress.completed,
        "lessons_excused": progress.excused,
        "lessons_skipped": progress.skipped,
        "completion_percentage": progress.percentage,
        "next_lesson": progress.next_lesson,
        "minutes_logged": minutes,
        "review_due": review_due(enrollment, minutes),
        "grade_percentage": grade.percentage,
        "grade_letter": grade.letter,
        "status_history": [StatusEventRead.model_validate(e) for e in enrollment.status_history],
        **_credit(enrollment, db),
        **_pace(enrollment, minutes, db),
    }
    stored = {
        field: getattr(enrollment, field)
        for field in EnrollmentRead.model_fields
        if field not in derived
    }
    return EnrollmentRead(**stored, **derived)


def _lesson_reads(enrollment: Enrollment) -> list[EnrollmentLessonRead]:
    rows = {lesson.number: lesson for lesson in enrollment.lessons}
    progress = {row.number: row for row in enrollment.progress}
    keys = lesson_keys(enrollment, enrollment.curriculum_id)
    result = []
    for number in lesson_numbers(enrollment):
        row = rows.get(number)
        done = progress.get(number)
        result.append(
            EnrollmentLessonRead(
                number=number,
                key=keys[number],
                name=row.name if row else default_lesson_name(number),
                unit=row.unit if row else None,
                description=row.description if row else None,
                estimated_minutes=row.estimated_minutes if row else None,
                assignment_templates=row.assignment_templates if row else None,
                notes=row.notes if row else None,
                status=done.status if done else LessonStatus.not_started,
                completed_date=done.completed_date if done else None,
                reason=done.reason if done else None,
            )
        )
    return result


def _lesson_read(enrollment: Enrollment, number: int) -> EnrollmentLessonRead:
    return next(lesson for lesson in _lesson_reads(enrollment) if lesson.number == number)


def _require_lesson(enrollment: Enrollment, number: int) -> None:
    if number not in lesson_numbers(enrollment):
        raise HTTPException(404, "Lesson not found")


def set_progress(
    enrollment: Enrollment,
    number: int,
    status: LessonStatus,
    completed_date: date_type | None,
    reason: str | None,
    db: Session,
) -> None:
    """Records a lesson's status. A dated completion also counts that day as a school
    day, as an assessment or a logged activity does."""
    row = next((r for r in enrollment.progress if r.number == number), None)
    if status == LessonStatus.not_started:
        if row:
            enrollment.progress.remove(row)
        return
    if row is None:
        row = LessonProgress(number=number)
        enrollment.progress.append(row)
    row.status = status
    row.completed_date = completed_date if status in DONE_STATUSES else None
    row.reason = reason
    if row.completed_date:
        get_or_create_school_day(enrollment.student_id, row.completed_date, db)


def _record_status(
    enrollment: Enrollment, status: EnrollmentStatus, on: date_type, reason: str | None
) -> None:
    enrollment.status = status
    enrollment.status_history.append(
        EnrollmentStatusEvent(status=status, date=on, reason=reason)
    )


def complete_from_activity(
    enrollment: Enrollment, number: int, on: date_type, db: Session
) -> None:
    """Completes the lesson an activity was logged against, dated with the activity. A
    lesson already done keeps its own date."""
    current = next((r for r in enrollment.progress if r.number == number), None)
    if current is None or current.status not in DONE_STATUSES:
        set_progress(enrollment, number, LessonStatus.completed, on, None, db)


@router.get("", response_model=list[EnrollmentRead])
def list_enrollments(
    student_id: uuid.UUID | None = None,
    curriculum_id: uuid.UUID | None = None,
    status: EnrollmentStatus | None = None,
    db: Session = Depends(get_db),
):
    query = db.query(Enrollment)
    if student_id is not None:
        query = query.filter(Enrollment.student_id == student_id)
    if curriculum_id is not None:
        query = query.filter(Enrollment.curriculum_id == curriculum_id)
    if status is not None:
        query = query.filter(Enrollment.status == status)
    enrollments = query.order_by(Enrollment.name, Enrollment.id).all()
    scales = {
        student: active_scale(student, db) for student in {e.student_id for e in enrollments}
    }
    return [_to_read(e, db, scales[e.student_id]) for e in enrollments]


@router.post("", response_model=EnrollmentRead, status_code=201)
def create_enrollment(payload: EnrollmentCreate, db: Session = Depends(get_db)):
    student = db.get(Student, payload.student_id)
    if not student:
        raise HTTPException(404, "Student not found")
    curriculum = db.get(Curriculum, payload.curriculum_id)
    if not curriculum or curriculum.family_id != student.family_id:
        raise HTTPException(404, "Curriculum not found")
    if curriculum.archived:
        raise HTTPException(409, "This curriculum is archived. Restore it to use it again.")
    if payload.predecessor_id:
        previous = db.get(Enrollment, payload.predecessor_id)
        if not previous or previous.student_id != student.id:
            raise HTTPException(422, "The predecessor is not an enrollment of this student")

    enrollment = new_enrollment(student.id, curriculum)
    enrollment.predecessor_id = payload.predecessor_id
    started = payload.started_date
    if started is None and payload.status != EnrollmentStatus.planned:
        started = date_type.today()
    enrollment.started_date = started
    if payload.status == EnrollmentStatus.completed:
        enrollment.completed_date = date_type.today()
    _record_status(enrollment, payload.status, started or date_type.today(), None)

    if payload.start_at_lesson and payload.start_at_lesson > 1:
        reason = f"Started at lesson {payload.start_at_lesson}"
        for number in lesson_numbers(enrollment):
            if number < payload.start_at_lesson:
                enrollment.progress.append(
                    LessonProgress(number=number, status=LessonStatus.excused, reason=reason)
                )
    db.add(enrollment)
    db.commit()
    return _to_read(enrollment, db)


@router.get("/{enrollment_id}", response_model=EnrollmentRead)
def get_enrollment(enrollment_id: uuid.UUID, db: Session = Depends(get_db)):
    return _to_read(_get(enrollment_id, db), db)


@router.patch("/{enrollment_id}", response_model=EnrollmentRead)
def update_enrollment(
    enrollment_id: uuid.UUID, payload: EnrollmentUpdate, db: Session = Depends(get_db)
):
    enrollment = _get(enrollment_id, db)
    sent = payload.model_fields_set
    if "started_date" in sent:
        enrollment.started_date = payload.started_date
    if payload.status is not None and payload.status != enrollment.status:
        on = payload.status_date or date_type.today()
        if enrollment.status == EnrollmentStatus.completed:
            # Reopened: the summary no longer holds, and the review is not to open
            # again until the lessons change.
            enrollment.completion_summary = None
            enrollment.review_dismissed = lesson_state(enrollment)
        _record_status(enrollment, payload.status, on, payload.end_reason)
        enrollment.completed_date = on if payload.status == EnrollmentStatus.completed else None
        enrollment.end_reason = payload.end_reason if payload.status in ENDED_STATUSES else None
        if payload.status == EnrollmentStatus.active and enrollment.started_date is None:
            enrollment.started_date = on
    elif "end_reason" in sent:
        enrollment.end_reason = payload.end_reason
    if "target_date" in sent:
        enrollment.target_date = payload.target_date
    if "completed_date" in sent and enrollment.status == EnrollmentStatus.completed:
        enrollment.completed_date = payload.completed_date
    db.commit()
    return _to_read(enrollment, db)


@router.delete("/{enrollment_id}", status_code=204)
def delete_enrollment(enrollment_id: uuid.UUID, db: Session = Depends(get_db)):
    """Only an enrollment with nothing recorded against it can be removed; any other
    keeps its history and is set aside instead."""
    enrollment = _get(enrollment_id, db)
    worked = enrollment.progress and any(
        row.status != LessonStatus.excused for row in enrollment.progress
    )
    noted = any(lesson.notes for lesson in enrollment.lessons)
    linked = any(
        db.scalar(select(model.id).where(model.enrollment_id == enrollment.id).limit(1))
        for model in (Assessment, InstructionRecord, CourseRecord)
    )
    if worked or noted or linked:
        raise HTTPException(
            409,
            "Progress, notes, assignments, activities or a course record are kept for this "
            "curriculum. "
            "Set it aside to keep them.",
        )
    db.delete(enrollment)
    db.commit()


@router.get("/{enrollment_id}/activities", response_model=list[EnrollmentActivityRead])
def list_activities(enrollment_id: uuid.UUID, db: Session = Depends(get_db)):
    """The activities logged against the curriculum, the latest first. One on a day that
    does not count toward attendance is listed and marked, as its time is left out of the
    curriculum's total."""
    enrollment = _get(enrollment_id, db)
    rows = db.execute(
        select(InstructionRecord, SchoolDay.date, SchoolDay.status)
        .join(SchoolDay, InstructionRecord.school_day_id == SchoolDay.id)
        .where(InstructionRecord.enrollment_id == enrollment.id)
        .order_by(SchoolDay.date.desc(), InstructionRecord.created_at.desc(), InstructionRecord.id)
    )
    return [
        EnrollmentActivityRead(
            id=record.id,
            date=day,
            lesson_number=record.lesson_number,
            activity_description=record.activity_description,
            duration_minutes=record.duration_minutes,
            counted=status in ATTENDANCE_STATUSES,
        )
        for record, day, status in rows
    ]


@router.get("/{enrollment_id}/lessons", response_model=list[EnrollmentLessonRead])
def list_lessons(enrollment_id: uuid.UUID, db: Session = Depends(get_db)):
    return _lesson_reads(_get(enrollment_id, db))


@router.post("/{enrollment_id}/lessons", response_model=EnrollmentLessonRead, status_code=201)
def add_lesson(
    enrollment_id: uuid.UUID, payload: EnrollmentLessonCreate, db: Session = Depends(get_db)
):
    enrollment = _get(enrollment_id, db)
    numbers = lesson_numbers(enrollment)
    number = payload.number or (numbers[-1] + 1 if numbers else 1)
    if number in numbers:
        raise HTTPException(409, f"Lesson {number} already exists")
    data = payload.model_dump(mode="json")
    data.update(number=number, name=payload.name or default_lesson_name(number), key=uuid.uuid4())
    enrollment.lessons.append(EnrollmentLesson(**data))
    db.commit()
    return _lesson_read(enrollment, number)


@router.put("/{enrollment_id}/lessons/order", response_model=list[EnrollmentLessonRead])
def order_lessons(
    enrollment_id: uuid.UUID, payload: LessonOrderRequest, db: Session = Depends(get_db)
):
    enrollment = _get(enrollment_id, db)
    numbers = lesson_numbers(enrollment)
    if sorted(payload.numbers) != numbers:
        raise HTTPException(409, "The lessons have changed. Reload the page and try again.")
    # A new order is no new evidence, so a dismissed completion review stays dismissed.
    dismissed = enrollment.review_dismissed == lesson_state(enrollment)
    renumber_lessons(enrollment, dict(zip(payload.numbers, numbers)), db)
    if dismissed:
        enrollment.review_dismissed = lesson_state(enrollment)
    db.commit()
    db.refresh(enrollment)
    return _lesson_reads(enrollment)


@router.patch("/{enrollment_id}/lessons/{number}", response_model=EnrollmentLessonRead)
def update_lesson(
    enrollment_id: uuid.UUID,
    number: int,
    payload: EnrollmentLessonUpdate,
    db: Session = Depends(get_db),
):
    enrollment = _get(enrollment_id, db)
    _require_lesson(enrollment, number)
    sent = payload.model_fields_set

    definition = {
        key: getattr(payload, key)
        for key in DEFINITION_FIELDS
        if key in sent and (key != "name" or payload.name is not None)
    }
    if definition:
        add_lesson_rows(enrollment, [number])
        row = next(r for r in enrollment.lessons if r.number == number)
        for key, value in definition.items():
            setattr(row, key, value)

    if sent & {"status", "completed_date", "reason"}:
        current = next((r for r in enrollment.progress if r.number == number), None)
        status = payload.status or (current.status if current else LessonStatus.not_started)
        if "completed_date" in sent:
            completed_date = payload.completed_date
        elif current and current.status in DONE_STATUSES:
            completed_date = current.completed_date
        else:
            completed_date = date_type.today()
        reason = payload.reason
        if "reason" not in sent and current and current.status == status:
            reason = current.reason
        set_progress(enrollment, number, status, completed_date, reason, db)

    db.commit()
    return _lesson_read(enrollment, number)


@router.delete("/{enrollment_id}/lessons/{number}", status_code=204)
def delete_lesson(
    enrollment_id: uuid.UUID,
    number: int,
    key: uuid.UUID | None = None,
    db: Session = Depends(get_db),
):
    """With a key, the lesson that has it is deleted, whatever its number is by now."""
    enrollment = _get(enrollment_id, db)
    if key is not None:
        keys = lesson_keys(enrollment, enrollment.curriculum_id)
        number = next((n for n, k in keys.items() if k == key), None)
    _require_lesson(enrollment, number)
    if any(row.number == number for row in enrollment.progress) or number in linked_lesson_numbers(
        enrollment.id, db
    ):
        raise HTTPException(
            409, "Work is recorded for this lesson. Excuse it instead, or clear the work first."
        )
    # Removing a lesson from a counted structure needs a row for each of the others.
    if enrollment.lesson_count and number <= enrollment.lesson_count:
        add_lesson_rows(enrollment, set(range(1, enrollment.lesson_count + 1)) - {number})
        enrollment.lesson_count = None
    for row in [r for r in enrollment.lessons if r.number == number]:
        enrollment.lessons.remove(row)
    db.commit()


@router.post("/{enrollment_id}/lessons/complete-through", response_model=EnrollmentRead)
def complete_through(
    enrollment_id: uuid.UUID, payload: CompleteThroughRequest, db: Session = Depends(get_db)
):
    """Marks every outstanding lesson up to and including the number as completed.
    Excused lessons and ones already done are left as they are."""
    enrollment = _get(enrollment_id, db)
    current = {row.number: row.status for row in enrollment.progress}
    for number in lesson_numbers(enrollment):
        if number > payload.number:
            break
        if current.get(number) in (*DONE_STATUSES, LessonStatus.excused):
            continue
        set_progress(
            enrollment, number, LessonStatus.completed, payload.completed_date, None, db
        )
    db.commit()
    return _to_read(enrollment, db)


@router.post("/{enrollment_id}/lessons/excuse", response_model=EnrollmentRead)
def excuse_range(
    enrollment_id: uuid.UUID, payload: ExcuseRangeRequest, db: Session = Depends(get_db)
):
    """Excuses the lessons in the range that are not already done."""
    if payload.to_number < payload.from_number:
        raise HTTPException(422, "to_number must be on or after from_number")
    enrollment = _get(enrollment_id, db)
    current = {row.number: row.status for row in enrollment.progress}
    for number in lesson_numbers(enrollment):
        if payload.from_number <= number <= payload.to_number:
            if current.get(number) not in DONE_STATUSES:
                set_progress(
                    enrollment, number, LessonStatus.excused, None, payload.reason, db
                )
    db.commit()
    return _to_read(enrollment, db)


@router.post("/{enrollment_id}/lessons/excuse-rest", response_model=EnrollmentRead)
def excuse_rest(enrollment_id: uuid.UUID, db: Session = Depends(get_db)):
    """Excuses every lesson that is neither done nor excused, for finishing early."""
    enrollment = _get(enrollment_id, db)
    for number in outstanding_numbers(enrollment):
        set_progress(enrollment, number, LessonStatus.excused, None, "Finished early", db)
    db.commit()
    return _to_read(enrollment, db)


def complete(enrollment: Enrollment, on: date_type | None, db: Session) -> None:
    """Records the parent's decision that the curriculum is complete, with the evidence
    it was made on. One already completed keeps its date."""
    if enrollment.status != EnrollmentStatus.completed:
        on = on or date_type.today()
        _record_status(enrollment, EnrollmentStatus.completed, on, None)
        enrollment.completed_date = on
        enrollment.end_reason = None
        if enrollment.started_date is None:
            enrollment.started_date = on
    elif on:
        enrollment.completed_date = on
    enrollment.completion_summary = evidence(enrollment, db)
