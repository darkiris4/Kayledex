import { useEffect, useState } from "react"
import { api, type Curriculum, type Subject } from "@/lib/api"
import { TRACKING_LABELS } from "@/lib/enrollments"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LessonListInput } from "@/components/LessonListInput"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog"

function EditCurriculumDialog({
  curriculum,
  onSaved,
}: {
  curriculum: Curriculum
  onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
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
    if (!open) return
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
  }, [open, curriculum])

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
            .join(", ")}? Progress stays with each lesson number.`,
        )
      ) {
        await api.curricula.apply(
          curriculum.id,
          copies.map((c) => c.id),
        )
      }
      setOpen(false)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Edit
        </Button>
      </DialogTrigger>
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
          <Button variant="outline" onClick={() => setOpen(false)}>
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
          <ul className="flex flex-col gap-3 pointer-coarse:gap-5">
            {library.map((curriculum) => (
              <li
                key={curriculum.id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span>
                  {curriculum.name}
                  <span className="ml-2 text-xs text-muted-foreground">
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
                </span>
                <span className="flex flex-wrap gap-2 pointer-coarse:gap-3">
                  <EditCurriculumDialog curriculum={curriculum} onSaved={onChanged} />
                  {curriculum.tracking === "lessons" && (
                    <Button asChild size="sm" variant="outline">
                      <a href={api.curricula.csvUrl(curriculum.id)}>Export CSV</a>
                    </Button>
                  )}
                  {curriculum.archived ? (
                    <Button size="sm" variant="ghost" onClick={() => restore(curriculum)}>
                      Restore
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => remove(curriculum)}
                    >
                      {curriculum.in_use ? "Archive" : "Delete"}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
