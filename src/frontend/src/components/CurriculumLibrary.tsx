import { useEffect, useState } from "react"
import { api, type Curriculum, type Subject } from "@/lib/api"
import { TRACKING_LABELS } from "@/lib/enrollments"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ActionMenu } from "@/components/ActionMenu"
import { LessonListInput } from "@/components/LessonListInput"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"

function EditCurriculumDialog({
  curriculum,
  onSaved,
  onClose,
}: {
  curriculum: Curriculum
  onSaved: () => void
  onClose: () => void
}) {
  const [name, setName] = useState("")
  const [publisher, setPublisher] = useState("")
  const [lessonCount, setLessonCount] = useState("")
  const [lessonList, setLessonList] = useState("")
  const [originalList, setOriginalList] = useState("")
  const [goalHours, setGoalHours] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A curriculum made from a count alone is edited as a count.
  const counted = curriculum.lessons.length === 0

  useEffect(() => {
    setName(curriculum.name)
    setPublisher(curriculum.publisher ?? "")
    setLessonCount(curriculum.lesson_count?.toString() ?? "")
    setGoalHours(curriculum.goal_hours?.toString() ?? "")
    setLessonList("")
    setOriginalList("")
    setError(null)
    if (curriculum.lessons.length > 0) {
      api.curricula.csv(curriculum.id).then((text) => {
        const list = text.replace(/\r\n/g, "\n")
        setLessonList(list)
        setOriginalList(list)
      })
    }
  }, [curriculum])

  async function handleSave() {
    if (!name) return
    setSaving(true)
    setError(null)
    try {
      const changes: Partial<Curriculum> = {
        name,
        publisher: publisher || null,
      }
      if (curriculum.tracking === "goal") {
        changes.goal_hours = goalHours ? Number(goalHours) : null
      }
      if (curriculum.tracking === "lessons") {
        if (counted && !lessonList) {
          changes.lesson_count = lessonCount ? Number(lessonCount) : null
        } else if (lessonList !== originalList) {
          changes.lessons = await api.curricula.parseLessons(lessonList)
          changes.lesson_count = null
        }
      }
      const result = await api.curricula.update(curriculum.id, changes)
      const copies = result.out_of_date_enrollments
      if (
        copies.length > 0 &&
        window.confirm(
          `Also apply this change to the copy being used by ${copies
            .map((c) => c.student_name)
            .join(", ")}? The copy takes the library's order, and progress stays with its lesson.`,
        )
      ) {
        await api.curricula.apply(
          curriculum.id,
          copies.map((c) => c.id),
        )
      }
      onClose()
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Curriculum</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Publisher</Label>
            <Input value={publisher} onChange={(e) => setPublisher(e.target.value)} />
          </div>
          {curriculum.tracking === "goal" && (
            <div className="flex flex-col gap-2">
              <Label>Goal (hours)</Label>
              <Input type="number" value={goalHours} onChange={(e) => setGoalHours(e.target.value)} />
            </div>
          )}
          {curriculum.tracking === "lessons" && (
            <>
              {counted && (
                <div className="flex flex-col gap-2">
                  <Label>Number of lessons</Label>
                  <Input
                    type="number"
                    value={lessonCount}
                    onChange={(e) => setLessonCount(e.target.value)}
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Label>Lesson list{counted ? " (optional, replaces the count)" : ""}</Label>
                <LessonListInput value={lessonList} onChange={setLessonList} />
              </div>
            </>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!name || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

interface CurriculumLibraryProps {
  library: Curriculum[]
  subjects: Subject[]
  onChanged: () => void
}

export function CurriculumLibrary({ library, subjects, onChanged }: CurriculumLibraryProps) {
  const [editing, setEditing] = useState<Curriculum | null>(null)

  async function remove(curriculum: Curriculum) {
    const question = curriculum.in_use
      ? `Archive "${curriculum.name}"? Students using it keep their copies.`
      : `Delete "${curriculum.name}" from the library?`
    if (!window.confirm(question)) return
    await api.curricula.delete(curriculum.id)
    onChanged()
  }

  async function restore(curriculum: Curriculum) {
    await api.curricula.update(curriculum.id, { archived: false })
    onChanged()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Curriculum Library</CardTitle>
      </CardHeader>
      <CardContent>
        {library.length === 0 ? (
          <p className="text-sm text-muted-foreground">No curricula in the library yet.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {library.map((curriculum) => (
              <li key={curriculum.id} className="flex items-center gap-2 text-sm">
                <button
                  type="button"
                  onClick={() => setEditing(curriculum)}
                  className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2 rounded-md px-1 text-left hover:bg-muted"
                >
                  <span>{curriculum.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {[
                      subjects.find((s) => s.id === curriculum.subject_id)?.name,
                      curriculum.publisher,
                      curriculum.tracking === "lessons"
                        ? `${curriculum.lessons_total} lessons`
                        : TRACKING_LABELS[curriculum.tracking],
                      curriculum.archived ? "Archived" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </button>
                <ActionMenu
                  label={`Actions for library entry ${curriculum.name}`}
                  actions={[
                    { label: "Edit", onSelect: () => setEditing(curriculum) },
                    ...(curriculum.tracking === "lessons"
                      ? [
                          {
                            label: "Export CSV",
                            onSelect: () =>
                              window.location.assign(api.curricula.csvUrl(curriculum.id)),
                          },
                        ]
                      : []),
                    curriculum.archived
                      ? { label: "Restore", onSelect: () => restore(curriculum) }
                      : {
                          label: curriculum.in_use ? "Archive" : "Delete",
                          onSelect: () => remove(curriculum),
                          destructive: true,
                        },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
        {editing && (
          <EditCurriculumDialog
            curriculum={editing}
            onSaved={onChanged}
            onClose={() => setEditing(null)}
          />
        )}
      </CardContent>
    </Card>
  )
}
