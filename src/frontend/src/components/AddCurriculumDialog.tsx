import { Plus } from "lucide-react"
import { useEffect, useState } from "react"
import { api, type Curriculum, type Enrollment, type Subject, type TrackingMethod } from "@/lib/api"
import { GRADE_LEVELS } from "@/lib/gradeLevels"
import { TRACKING_LABELS } from "@/lib/enrollments"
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const NEW = "new"

interface AddCurriculumDialogProps {
  familyId: string
  studentId: string
  subjects: Subject[]
  library: Curriculum[]
  onAdded: () => void
  // Given, the dialog is open from the start and the new curriculum follows this one.
  follows?: Enrollment
  onStarted?: () => void
  onClose?: () => void
}

// Starts a student on a curriculum, one from the family's library or a new one.
export function AddCurriculumDialog({
  familyId,
  studentId,
  subjects,
  library,
  onAdded,
  follows,
  onStarted,
  onClose,
}: AddCurriculumDialogProps) {
  const [open, setOpenState] = useState(follows != null)

  function setOpen(next: boolean) {
    setOpenState(next)
    if (!next) onClose?.()
  }
  const [source, setSource] = useState(NEW)
  const [subjectId, setSubjectId] = useState("")
  const [name, setName] = useState("")
  const [publisher, setPublisher] = useState("")
  const [gradeLevel, setGradeLevel] = useState("")
  const [tracking, setTracking] = useState<TrackingMethod>("lessons")
  const [detailed, setDetailed] = useState(false)
  const [lessonCount, setLessonCount] = useState("")
  const [lessonList, setLessonList] = useState("")
  const [goalHours, setGoalHours] = useState("")
  const [startAt, setStartAt] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSource(NEW)
    setSubjectId(follows?.subject_id ?? "")
    setName("")
    setPublisher("")
    setGradeLevel("")
    setTracking("lessons")
    setDetailed(false)
    setLessonCount("")
    setLessonList("")
    setGoalHours("")
    setStartAt("")
    setError(null)
  }, [open, follows])

  const available = library.filter((c) => !c.archived)
  const chosen = available.find((c) => c.id === source)
  const byLessons = (chosen?.tracking ?? tracking) === "lessons"
  const ready = chosen != null || (subjectId !== "" && name.trim() !== "")

  async function handleSave() {
    if (!ready) return
    setSaving(true)
    setError(null)
    try {
      let curriculumId = chosen?.id
      if (!curriculumId) {
        const lessons =
          byLessons && detailed ? await api.curricula.parseLessons(lessonList) : undefined
        const created = await api.curricula.create({
          family_id: familyId,
          subject_id: subjectId,
          name: name.trim(),
          publisher: publisher || undefined,
          grade_level: gradeLevel || undefined,
          tracking,
          lesson_count: byLessons && !detailed && lessonCount ? Number(lessonCount) : undefined,
          goal_hours: tracking === "goal" && goalHours ? Number(goalHours) : undefined,
          lessons,
        })
        curriculumId = created.id
        // Kept selected, so that a failed enrollment does not create a second entry.
        setSource(created.id)
        onAdded()
      }
      await api.enrollments.create({
        student_id: studentId,
        curriculum_id: curriculumId,
        start_at_lesson: byLessons && startAt ? Number(startAt) : undefined,
        predecessor_id: follows?.id,
      })
      setOpen(false)
      onAdded()
      onStarted?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!follows && (
        <DialogTrigger asChild>
          <Button>
            <Plus />
            Curriculum
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Curriculum</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {available.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label>From</Label>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger aria-label="From">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEW}>A new curriculum</SelectItem>
                  {available.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                      {c.publisher ? ` (${c.publisher})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {!chosen && (
            <>
              <div className="flex flex-col gap-2">
                <Label>Subject</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger>
                    <SelectValue
                      placeholder={subjects.length ? "Select a subject" : "No subjects yet"}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {subjects.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Name</Label>
                <Input
                  placeholder="e.g. Saxon Math 4"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <Label>Publisher</Label>
                  <Input value={publisher} onChange={(e) => setPublisher(e.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label>Grade Level (optional)</Label>
                  <Select value={gradeLevel} onValueChange={setGradeLevel}>
                    <SelectTrigger>
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      {GRADE_LEVELS.map((g) => (
                        <SelectItem key={g} value={g}>
                          {g}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Label>Tracking</Label>
                <Select value={tracking} onValueChange={(v) => setTracking(v as TrackingMethod)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TRACKING_LABELS).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {tracking === "goal" && (
                <div className="flex flex-col gap-2">
                  <Label>Goal (hours)</Label>
                  <Input type="number" value={goalHours} onChange={(e) => setGoalHours(e.target.value)} />
                </div>
              )}
              {tracking === "lessons" && (
                <div className="flex flex-col gap-2">
                  <div className="flex gap-2 pointer-coarse:gap-3">
                    <Button
                      type="button"
                      size="sm"
                      variant={detailed ? "outline" : "secondary"}
                      aria-pressed={!detailed}
                      onClick={() => setDetailed(false)}
                    >
                      Lesson count
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={detailed ? "secondary" : "outline"}
                      aria-pressed={detailed}
                      onClick={() => setDetailed(true)}
                    >
                      Lesson list
                    </Button>
                  </div>
                  {detailed ? (
                    <LessonListInput value={lessonList} onChange={setLessonList} />
                  ) : (
                    <Input
                      type="number"
                      aria-label="Number of lessons"
                      placeholder="Number of lessons"
                      value={lessonCount}
                      onChange={(e) => setLessonCount(e.target.value)}
                    />
                  )}
                </div>
              )}
            </>
          )}

          {byLessons && (
            <div className="flex flex-col gap-2">
              <Label>Start at lesson (optional)</Label>
              <Input type="number" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!ready || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
