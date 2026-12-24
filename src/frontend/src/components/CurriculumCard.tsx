import { useCallback, useEffect, useState } from "react"
import { api, type Curriculum, type Lesson } from "@/lib/api"
import { Progress } from "@/components/ui/progress"
import { Checkbox } from "@/components/ui/checkbox"
import { AddLessonDialog } from "@/components/AddLessonDialog"
import { ActionMenu } from "@/components/ActionMenu"

interface CurriculumCardProps {
  curriculum: Curriculum
  onProgressChanged: () => void
}

export function CurriculumCard({ curriculum, onProgressChanged }: CurriculumCardProps) {
  const [lessons, setLessons] = useState<Lesson[]>([])

  const [editing, setEditing] = useState<Lesson | null>(null)

  const reloadLessons = useCallback(() => {
    api.lessons.list(curriculum.id).then(setLessons)
  }, [curriculum.id])

  useEffect(() => {
    reloadLessons()
  }, [reloadLessons])

  async function toggleLesson(lesson: Lesson) {
    const nextStatus = lesson.completion_status === "complete" ? "not_started" : "complete"
    await api.lessons.update(lesson.id, { completion_status: nextStatus })
    reloadLessons()
    onProgressChanged()
  }

  async function deleteLesson(lesson: Lesson) {
    if (!window.confirm(`Delete "${lesson.name}"?`)) return
    await api.lessons.delete(lesson.id)
    reloadLessons()
    onProgressChanged()
  }

  return (
    <div className="rounded-md border p-3">
      <div className="flex items-center justify-between">
        <div>
          <p className="font-medium">{curriculum.name}</p>
          {curriculum.publisher && (
            <p className="text-xs text-muted-foreground">{curriculum.publisher}</p>
          )}
        </div>
        <AddLessonDialog
          curriculumId={curriculum.id}
          nextNumber={lessons.length + 1}
          onAdded={() => {
            reloadLessons()
            onProgressChanged()
          }}
        />
      </div>

      {curriculum.lessons_total > 0 && (
        <div className="mt-2 flex items-center gap-2">
          <Progress value={curriculum.completion_percentage} className="h-2" />
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {curriculum.lessons_completed}/{curriculum.lessons_total} ·{" "}
            {curriculum.completion_percentage}%
          </span>
        </div>
      )}

      {lessons.length > 0 && (
        <ul className="mt-3 flex flex-col divide-y">
          {lessons.map((lesson) => (
            <li key={lesson.id} className="flex items-center gap-2 pointer-coarse:gap-4 text-sm">
              <Checkbox
                aria-label={`Completed: ${lesson.name}`}
                checked={lesson.completion_status === "complete"}
                onCheckedChange={() => toggleLesson(lesson)}
              />
              <button
                type="button"
                onClick={() => setEditing(lesson)}
                className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2 rounded-md px-1 text-left hover:bg-muted"
              >
                <span className={lesson.completion_status === "complete" ? "text-muted-foreground line-through" : ""}>
                  {lesson.number != null ? `${lesson.number}. ` : ""}
                  {lesson.name}
                </span>
                {lesson.completion_status === "complete" && lesson.completed_date && (
                  <span className="text-xs text-muted-foreground">
                    (completed {lesson.completed_date})
                  </span>
                )}
              </button>
              <ActionMenu
                label={`Actions for ${lesson.name}`}
                actions={[
                  { label: "Edit", onSelect: () => setEditing(lesson) },
                  { label: "Delete", onSelect: () => deleteLesson(lesson), destructive: true },
                ]}
              />
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <AddLessonDialog
          curriculumId={curriculum.id}
          nextNumber={lessons.length + 1}
          lesson={editing}
          onAdded={() => {
            reloadLessons()
            onProgressChanged()
          }}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}
    </div>
  )
}
