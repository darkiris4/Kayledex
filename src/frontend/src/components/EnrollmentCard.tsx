import { useCallback, useEffect, useState } from "react"
import {
  api,
  type Enrollment,
  type EnrollmentStatus,
  type AssignmentTemplate,
  type Lesson,
  type Subject,
} from "@/lib/api"
import { ENROLLMENT_STATUS_LABELS, LESSON_STATUS_LABELS } from "@/lib/enrollments"
import { formatMinutes } from "@/lib/format"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionMenu } from "@/components/ActionMenu"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { BulkLessonsDialog } from "@/components/BulkLessonsDialog"
import { LessonDialog } from "@/components/LessonDialog"

// Longer lesson lists start closed.
const OPEN_LIST_LIMIT = 12

interface EnrollmentCardProps {
  enrollment: Enrollment
  subjects: Subject[]
  onChanged: () => void
  onAssignmentAdded: () => void
  onReview: () => void
}

export function EnrollmentCard({
  enrollment,
  subjects,
  onChanged,
  onAssignmentAdded,
  onReview,
}: EnrollmentCardProps) {
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [showLessons, setShowLessons] = useState<boolean | null>(null)
  const [editing, setEditing] = useState<Lesson | null>(null)
  const [assessing, setAssessing] = useState<{
    lessonNumber: number
    template: AssignmentTemplate
  } | null>(null)
  const [bulk, setBulk] = useState<"complete" | "excuse" | null>(null)
  const subjectName = subjects.find((s) => s.id === enrollment.subject_id)?.name
  const byLessons = enrollment.tracking === "lessons"
  const underWay = enrollment.status === "active" || enrollment.status === "paused"
  const fullProgress = byLessons
    ? enrollment.lessons_total > 0 && enrollment.lessons_completed === enrollment.lessons_total
    : enrollment.goal_hours != null && enrollment.minutes_logged >= enrollment.goal_hours * 60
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
            onValueChange={(status) => {
              // Completing goes through the review, which marks nothing until confirmed.
              if (status === "completed") onReview()
              else {
                run(() =>
                  api.enrollments.update(enrollment.id, { status: status as EnrollmentStatus }),
                )
              }
            }}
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
          <ActionMenu
            label={`Actions for ${enrollment.name}`}
            actions={[
              ...(underWay
                ? [
                    {
                      label: fullProgress ? "Completion review…" : "Finish early…",
                      onSelect: onReview,
                    },
                  ]
                : []),
              ...(enrollment.status === "completed"
                ? [{ label: "Completion review…", onSelect: onReview }]
                : []),
              ...(byLessons && lessons.length > 0
                ? [
                    { label: "Complete through…", onSelect: () => setBulk("complete") },
                    { label: "Excuse lessons…", onSelect: () => setBulk("excuse") },
                  ]
                : []),
              { label: "Remove", onSelect: removeEnrollment, destructive: true },
            ]}
          />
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
        {enrollment.grade_percentage != null && (
          <p className="text-sm">
            Grade {enrollment.grade_percentage}%
            {enrollment.grade_letter ? ` · ${enrollment.grade_letter}` : ""}
          </p>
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
            </div>
            {listOpen && lessons.length > 0 && (
              <ul className="flex flex-col divide-y">
                {lessons.map((lesson) => {
                  const done = lesson.status === "completed" || lesson.status === "mastered"
                  return (
                    <li
                      key={lesson.number}
                      className="flex items-center gap-2 pointer-coarse:gap-4 text-sm"
                    >
                      <Checkbox
                        aria-label={`Lesson ${lesson.number} completed`}
                        checked={done}
                        onCheckedChange={() => toggleLesson(lesson)}
                      />
                      <button
                        type="button"
                        onClick={() => setEditing(lesson)}
                        className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2 rounded-md px-1 text-left hover:bg-muted"
                      >
                        <span className={done ? "text-muted-foreground line-through" : ""}>
                          {lesson.number}. {lesson.name}
                        </span>
                        {lesson.status !== "not_started" && (
                          <span className="text-xs text-muted-foreground">
                            ({LESSON_STATUS_LABELS[lesson.status].toLowerCase()}
                            {lesson.completed_date ? ` ${lesson.completed_date}` : ""})
                          </span>
                        )}
                      </button>
                      <ActionMenu
                        label={`Actions for ${lesson.name}`}
                        actions={[
                          { label: "Edit", onSelect: () => setEditing(lesson) },
                          ...(lesson.assignment_templates ?? []).map((template) => ({
                            label: `Add assignment: ${template.name}`,
                            onSelect: () =>
                              setAssessing({ lessonNumber: lesson.number, template }),
                          })),
                          {
                            label: "Delete",
                            onSelect: () => deleteLesson(lesson),
                            destructive: true,
                          },
                        ]}
                      />
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
        {editing && (
          <LessonDialog
            enrollmentId={enrollment.id}
            lesson={editing}
            onSaved={onChanged}
            open
            onOpenChange={(open) => !open && setEditing(null)}
          />
        )}
        {assessing && (
          <AssignmentDialog
            studentId={enrollment.student_id}
            subjects={subjects}
            enrollments={[enrollment]}
            onSaved={onAssignmentAdded}
            template={{ ...assessing.template, lessonNumber: assessing.lessonNumber }}
            open
            onOpenChange={(open) => !open && setAssessing(null)}
          />
        )}
        {bulk && (
          <BulkLessonsDialog
            enrollmentId={enrollment.id}
            action={bulk}
            onSaved={onChanged}
            onClose={() => setBulk(null)}
          />
        )}
      </CardContent>
    </Card>
  )
}
