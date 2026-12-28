import { useCallback, useEffect, useState } from "react"
import {
  api,
  type AssignmentTemplate,
  type Enrollment,
  type Lesson,
  type Subject,
} from "@/lib/api"
import { Card, CardContent } from "@/components/ui/card"
import { Chevron, Group, ROW, RowText, Section } from "@/components/ui/page"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { BulkLessonsDialog } from "@/components/BulkLessonsDialog"
import { LessonDialog } from "@/components/LessonDialog"
import { LessonRow } from "@/components/LessonRow"
import { DragArea } from "@/lib/drag"
import { deleteNow, deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"

// Longer lesson lists start at the lessons around the next one.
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
  // A short list is always open in full: it has no button to open it again.
  const listOpen = lessons.length <= OPEN_LIST_LIMIT || (showLessons ?? false)

  const reloadLessons = useCallback(() => {
    api.enrollments.lessons(enrollment.id).then(setLessons)
  }, [enrollment])

  useEffect(() => {
    reloadLessons()
  }, [reloadLessons])

  const deleted = useDeleted()
  const lessonKey = (lesson: Lesson) => `lesson:${enrollment.id}:${lesson.key}`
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

  const shown = lessons.filter((l) => !deleted(lessonKey(l)))
  // A long list that is closed shows the lessons around the next one.
  const next = shown.findIndex((l) => l.number === enrollment.next_lesson)
  const from = Math.max(0, (next < 0 ? shown.length : next) - 3)
  const [ordering, setOrdering] = useState(false)
  const skipped = shown.filter((l) => l.status === "skipped")

  // Puts a lesson where another one is, shifting those between.
  async function moveLesson(number: number, to: number) {
    const numbers = shown.map((l) => l.number)
    const from = numbers.indexOf(number)
    const at = numbers.indexOf(to)
    if (ordering || from < 0 || at < 0 || from === at) return
    numbers.splice(at, 0, ...numbers.splice(from, 1))
    setOrdering(true)
    // The new order names every lesson left, so a held deletion goes first.
    await Promise.all(
      lessons.filter((l) => deleted(lessonKey(l))).map((l) => deleteNow(lessonKey(l))),
    )
    await run(async () => setLessons(await api.enrollments.orderLessons(enrollment.id, numbers)))
    setOrdering(false)
  }

  function deleteLesson(lesson: Lesson) {
    deleteWithUndo({
      key: lessonKey(lesson),
      message: `Deleted ${lesson.name}`,
      remove: () => api.enrollments.deleteLesson(enrollment.id, lesson),
      reusableKey: true,
    })
  }

  return (
    <Section label="Lessons">
      {lessons.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground">No lessons yet.</CardContent>
        </Card>
      )}
      {lessons.length > 0 && (
        <DragArea
          onDrop={(sourceId, targetId) => {
            if (targetId) moveLesson(Number(sourceId.split(":")[1]), Number(targetId.split(":")[1]))
          }}
        >
          <Group>
            {shown.map((lesson, index) => !listOpen && (index < from || index >= from + 8) ? null : (
              <LessonRow
                key={lesson.key ?? lesson.number}
                lesson={lesson}
                onToggle={() => toggleLesson(lesson)}
                onOpen={() => setEditing(lesson)}
                actions={[
                  { label: "Edit", onSelect: () => setEditing(lesson) },
                  ...(index > 0
                    ? [
                        {
                          label: "Move up",
                          onSelect: () => moveLesson(lesson.number, shown[index - 1].number),
                        },
                      ]
                    : []),
                  ...(index < shown.length - 1
                    ? [
                        {
                          label: "Move down",
                          onSelect: () => moveLesson(lesson.number, shown[index + 1].number),
                        },
                      ]
                    : []),
                  ...(lesson.assignment_templates ?? []).map((template) => ({
                    label: `Add assignment: ${template.name}`,
                    onSelect: () => setAssessing({ lessonNumber: lesson.number, template }),
                  })),
                  { label: "Delete", onSelect: () => deleteLesson(lesson), destructive: true },
                ]}
              />
            ))}
          </Group>
        </DragArea>
      )}
      {skipped.length > 0 && (
        <Group>
          <li>
            <button type="button" className={`${ROW} hover:bg-muted`} onClick={() => setEditing(skipped[0])}>
              <RowText
                title={`Skipped lessons (${skipped.length})`}
                detail={`Lesson ${skipped.map((l) => l.number).join(", ")}. They stay outstanding until completed or excused.`}
              />
              <Chevron />
            </button>
          </li>
        </Group>
      )}
      {lessons.length > OPEN_LIST_LIMIT && (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => setShowLessons(!listOpen)}
        >
          {listOpen ? "Show fewer lessons" : `Show ${lessons.length} lessons`}
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <LessonDialog enrollmentId={enrollment.id} onSaved={onChanged} />
        {lessons.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" aria-label="Actions for all lessons">
                Bulk actions
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onSelect={() => setBulk("complete")}>Complete through…</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setBulk("excuse")}>Excuse lessons…</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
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
    </Section>
  )
}
