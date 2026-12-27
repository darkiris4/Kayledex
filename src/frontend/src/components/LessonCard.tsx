import { useCallback, useEffect, useState } from "react"
import {
  api,
  type AssignmentTemplate,
  type Enrollment,
  type Lesson,
  type Subject,
} from "@/lib/api"
import { LESSON_STATUS_LABELS } from "@/lib/enrollments"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/components/ActionMenu"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { BulkLessonsDialog } from "@/components/BulkLessonsDialog"
import { LessonDialog } from "@/components/LessonDialog"
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"

// Longer lesson lists start closed.
const OPEN_LIST_LIMIT = 12

interface LessonCardProps {
  enrollment: Enrollment
  subjects: Subject[]
  onChanged: () => void
  onAssignmentAdded: () => void
}

export function LessonCard({
  enrollment,
  subjects,
  onChanged,
  onAssignmentAdded,
}: LessonCardProps) {
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [showLessons, setShowLessons] = useState<boolean | null>(null)
  const [editing, setEditing] = useState<Lesson | null>(null)
  const [assessing, setAssessing] = useState<{
    lessonNumber: number
    template: AssignmentTemplate
  } | null>(null)
  const [bulk, setBulk] = useState<"complete" | "excuse" | null>(null)
  // A short list is always open: it has no button to open it again.
  const listOpen = lessons.length <= OPEN_LIST_LIMIT || (showLessons ?? false)

  const reloadLessons = useCallback(() => {
    api.enrollments.lessons(enrollment.id).then(setLessons)
  }, [enrollment])

  useEffect(() => {
    reloadLessons()
  }, [reloadLessons])

  const deleted = useDeleted()
  const lessonKey = (lesson: Lesson) => `lesson:${enrollment.id}:${lesson.number}`
  useOnDeleted(onChanged)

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

  function deleteLesson(lesson: Lesson) {
    deleteWithUndo({
      key: lessonKey(lesson),
      message: `Deleted ${lesson.name}`,
      remove: () => api.enrollments.deleteLesson(enrollment.id, lesson.number),
      reusableKey: true,
    })
  }

  return (
    <Card role="region" aria-label="Lessons">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Lessons</CardTitle>
        <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-3">
          <LessonDialog enrollmentId={enrollment.id} onSaved={onChanged} />
          {lessons.length > 0 && (
            <ActionMenu
              label="Actions for all lessons"
              actions={[
                { label: "Complete through…", onSelect: () => setBulk("complete") },
                { label: "Excuse lessons…", onSelect: () => setBulk("excuse") },
              ]}
            />
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {lessons.length === 0 && <p className="text-muted-foreground">No lessons yet.</p>}
        {lessons.length > OPEN_LIST_LIMIT && (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            onClick={() => setShowLessons(!listOpen)}
          >
            {listOpen ? "Hide lessons" : `Show ${lessons.length} lessons`}
          </Button>
        )}
        {listOpen && lessons.length > 0 && (
          <ul className="flex flex-col divide-y">
            {lessons.filter((l) => !deleted(lessonKey(l))).map((lesson) => {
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
                        onSelect: () => setAssessing({ lessonNumber: lesson.number, template }),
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
