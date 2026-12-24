import { useCallback, useEffect, useState } from "react"
import { api, type Enrollment, type EnrollmentStatus, type Lesson, type Subject } from "@/lib/api"
import { ENROLLMENT_STATUS_LABELS, LESSON_STATUS_LABELS } from "@/lib/enrollments"
import { formatMinutes } from "@/lib/format"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AddAssessmentDialog } from "@/components/AddAssessmentDialog"
import { BulkLessonsDialog } from "@/components/BulkLessonsDialog"
import { LessonDialog } from "@/components/LessonDialog"

// Longer lesson lists start closed.
const OPEN_LIST_LIMIT = 12

interface EnrollmentCardProps {
  enrollment: Enrollment
  subjects: Subject[]
  onChanged: () => void
  onAssessmentAdded: () => void
}

export function EnrollmentCard({
  enrollment,
  subjects,
  onChanged,
  onAssessmentAdded,
}: EnrollmentCardProps) {
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [showLessons, setShowLessons] = useState<boolean | null>(null)
  const subjectName = subjects.find((s) => s.id === enrollment.subject_id)?.name
  const byLessons = enrollment.tracking === "lessons"
  const listOpen = showLessons ?? lessons.length <= OPEN_LIST_LIMIT

  const reloadLessons = useCallback(() => {
    api.enrollments.lessons(enrollment.id).then(setLessons)
  }, [enrollment])

  useEffect(() => {
    reloadLessons()
  }, [reloadLessons])

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
      onChanged()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to save")
    }
  }

  function toggleLesson(lesson: Lesson) {
    const done = lesson.status === "completed" || lesson.status === "mastered"
    run(() =>
      api.enrollments.updateLesson(enrollment.id, lesson.number, {
        status: done ? "not_started" : "completed",
      }),
    )
  }

  function removeEnrollment() {
    if (!window.confirm(`Remove "${enrollment.name}" from this student?`)) return
    run(() => api.enrollments.delete(enrollment.id))
  }

  function deleteLesson(lesson: Lesson) {
    if (!window.confirm(`Delete "${lesson.name}"?`)) return
    run(() => api.enrollments.deleteLesson(enrollment.id, lesson.number))
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>{enrollment.name}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {[subjectName, enrollment.publisher].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-y-4">
          <Select
            value={enrollment.status}
            onValueChange={(status) =>
              run(() =>
                api.enrollments.update(enrollment.id, { status: status as EnrollmentStatus }),
              )
            }
          >
            <SelectTrigger aria-label={`Status of ${enrollment.name}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(ENROLLMENT_STATUS_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:text-destructive"
            onClick={removeEnrollment}
          >
            Remove
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {byLessons && enrollment.lessons_total > 0 && (
          <div className="flex items-center gap-2">
            <Progress value={enrollment.completion_percentage} className="h-2" />
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {enrollment.lessons_completed}/{enrollment.lessons_total} ·{" "}
              {enrollment.completion_percentage}%
            </span>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          {[
            enrollment.next_lesson != null ? `Next: lesson ${enrollment.next_lesson}` : null,
            enrollment.tracking === "goal"
              ? `${formatMinutes(enrollment.minutes_logged)} of ${enrollment.goal_hours ?? 0} hours`
              : enrollment.minutes_logged > 0
                ? `${formatMinutes(enrollment.minutes_logged)} logged`
                : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>

        {byLessons && (
          <>
            <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-y-4">
              {lessons.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setShowLessons(!listOpen)}>
                  {listOpen ? "Hide lessons" : `Show ${lessons.length} lessons`}
                </Button>
              )}
              <LessonDialog enrollmentId={enrollment.id} onSaved={onChanged} />
              {lessons.length > 0 && (
                <>
                  <BulkLessonsDialog
                    enrollmentId={enrollment.id}
                    action="complete"
                    onSaved={onChanged}
                  />
                  <BulkLessonsDialog
                    enrollmentId={enrollment.id}
                    action="excuse"
                    onSaved={onChanged}
                  />
                </>
              )}
            </div>
            {listOpen && lessons.length > 0 && (
              <ul className="flex flex-col gap-1 pointer-coarse:gap-5 pointer-coarse:pt-2">
                {lessons.map((lesson) => {
                  const done = lesson.status === "completed" || lesson.status === "mastered"
                  return (
                    <li key={lesson.number} className="flex flex-wrap items-center gap-2 text-sm">
                      <Checkbox
                        aria-label={`Lesson ${lesson.number} completed`}
                        checked={done}
                        onCheckedChange={() => toggleLesson(lesson)}
                      />
                      <span className={done ? "text-muted-foreground line-through" : ""}>
                        {lesson.number}. {lesson.name}
                      </span>
                      {lesson.status !== "not_started" && (
                        <span className="text-xs text-muted-foreground">
                          ({LESSON_STATUS_LABELS[lesson.status].toLowerCase()}
                          {lesson.completed_date ? ` ${lesson.completed_date}` : ""})
                        </span>
                      )}
                      <div className="ml-auto flex flex-wrap gap-1">
                        {lesson.assignment_templates?.map((template, index) => (
                          <AddAssessmentDialog
                            key={index}
                            studentId={enrollment.student_id}
                            subjects={subjects}
                            enrollments={[enrollment]}
                            onAdded={onAssessmentAdded}
                            template={{ ...template, lessonNumber: lesson.number }}
                            trigger={
                              <Button size="sm" variant="ghost" className="h-6 px-2 text-xs">
                                + {template.name}
                              </Button>
                            }
                          />
                        ))}
                        <LessonDialog
                          enrollmentId={enrollment.id}
                          lesson={lesson}
                          onSaved={onChanged}
                          trigger={
                            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs">
                              Edit
                            </Button>
                          }
                        />
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
                          onClick={() => deleteLesson(lesson)}
                        >
                          Delete
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
