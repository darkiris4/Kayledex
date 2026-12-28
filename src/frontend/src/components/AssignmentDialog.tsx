import { Plus } from "lucide-react"
import { useEffect, useState } from "react"
import {
  api,
  type Assessment,
  type AssessmentType,
  type AssignmentStatus,
  type AssignmentTemplate,
  type Enrollment,
  type Lesson,
  type Subject,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toDateString } from "@/lib/dates"
import { ENROLLMENT_STATUS_LABELS } from "@/lib/enrollments"
import { useDialogState } from "@/lib/useDialogState"

const ASSIGNMENT_TYPES: AssessmentType[] = ["assignment", "quiz", "test", "project", "oral", "other"]
const NO_LESSON = "none"

interface AssignmentDialogProps {
  studentId: string
  subjects: Subject[]
  enrollments: Enrollment[]
  onSaved: () => void
  // Edited when given; otherwise a new assignment is created.
  assignment?: Assessment
  // Preselected for a new assignment.
  defaultEnrollmentId?: string
  // Starts a new assignment as done on this day.
  doneOn?: string
  trigger?: React.ReactNode
  // Fills the dialog from a lesson's assignment template; needs a single enrollment.
  template?: AssignmentTemplate & { lessonNumber: number }
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function AssignmentDialog({
  studentId,
  subjects,
  enrollments,
  onSaved,
  assignment,
  defaultEnrollmentId,
  doneOn,
  trigger,
  template,
  open: controlledOpen,
  onOpenChange,
}: AssignmentDialogProps) {
  const { open, setOpen, controlled } = useDialogState(controlledOpen, onOpenChange)
  const [enrollmentId, setEnrollmentId] = useState("")
  const [lessonNumber, setLessonNumber] = useState(NO_LESSON)
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [name, setName] = useState("")
  const [status, setStatus] = useState<AssignmentStatus>("todo")
  const [date, setDate] = useState("")
  const [type, setType] = useState<AssessmentType>("assignment")
  const [pointsEarned, setPointsEarned] = useState("")
  const [pointsPossible, setPointsPossible] = useState("")
  const [notes, setNotes] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The dialog stays mounted between entries, so the fields are reset on opening.
  useEffect(() => {
    if (!open) return
    const lesson = assignment?.lesson_number ?? template?.lessonNumber
    setEnrollmentId(
      assignment?.enrollment_id ?? (template ? enrollments[0].id : (defaultEnrollmentId ?? "")),
    )
    setLessonNumber(lesson?.toString() ?? NO_LESSON)
    setName(assignment?.name ?? template?.name ?? "")
    setStatus(assignment?.status ?? (doneOn ? "done" : "todo"))
    setDate(assignment?.date ?? doneOn ?? toDateString(new Date()))
    setType(assignment?.type ?? template?.type ?? "assignment")
    setPointsEarned(assignment?.points_earned?.toString() ?? "")
    setPointsPossible(
      (assignment?.points_possible ?? template?.points_possible)?.toString() ?? "",
    )
    setNotes(assignment?.notes ?? "")
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, doneOn, assignment?.id])

  useEffect(() => {
    if (!open || !enrollmentId) {
      setLessons([])
      return
    }
    api.enrollments.lessons(enrollmentId).then(setLessons)
  }, [open, enrollmentId])

  const subjectName = (id: string) => subjects.find((s) => s.id === id)?.name
  const choices = [...enrollments].sort(
    (a, b) =>
      (subjectName(a.subject_id) ?? "").localeCompare(subjectName(b.subject_id) ?? "") ||
      a.name.localeCompare(b.name),
  )
  // A score means the work is done.
  const done = status === "done" || pointsEarned !== ""
  const ready = Boolean(enrollmentId && name && (!done || date))

  async function handleSave() {
    if (!ready) return
    setSaving(true)
    setError(null)
    const data = {
      enrollment_id: enrollmentId,
      lesson_number: lessonNumber === NO_LESSON ? null : Number(lessonNumber),
      name,
      status: (done ? "done" : "todo") as AssignmentStatus,
      date: done ? date : null,
      type,
      points_earned: pointsEarned ? Number(pointsEarned) : null,
      points_possible: pointsPossible ? Number(pointsPossible) : null,
      notes: notes || null,
    }
    try {
      if (assignment) {
        await api.assessments.update(assignment.id, data)
      } else {
        await api.assessments.create({ student_id: studentId, ...data })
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
      {!controlled && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button variant="outline">
              <Plus />
              Assignment
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{assignment ? "Edit Assignment" : "Add Assignment"}</DialogTitle>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          {!template && (
            <div className="flex flex-col gap-2">
              <Label>Curriculum</Label>
              <Select
                value={enrollmentId}
                onValueChange={(value) => {
                  setEnrollmentId(value)
                  setLessonNumber(NO_LESSON)
                }}
                disabled={choices.length === 0}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select a curriculum" />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {[subjectName(e.subject_id), e.name].filter(Boolean).join(": ")}
                      {e.status !== "active"
                        ? ` (${ENROLLMENT_STATUS_LABELS[e.status].toLowerCase()})`
                        : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {choices.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Add a curriculum on the Learning page before adding an assignment.
                </p>
              )}
            </div>
          )}
          {!template && lessons.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label>Lesson (optional)</Label>
              <Select value={lessonNumber} onValueChange={setLessonNumber}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LESSON}>No lesson</SelectItem>
                  {lessons.map((l) => (
                    <SelectItem key={l.number} value={l.number.toString()}>
                      {l.number}. {l.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label>Name</Label>
            <Input
              placeholder="e.g. Chapter 3 Test"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label>Status</Label>
              <Select
                value={done ? "done" : "todo"}
                onValueChange={(v) => {
                  setStatus(v as AssignmentStatus)
                  if (v === "todo") setPointsEarned("")
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todo">To do</SelectItem>
                  <SelectItem value="done">Done</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-2">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as AssessmentType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSIGNMENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t[0].toUpperCase() + t.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {done && (
            <div className="flex flex-col gap-2">
              <Label>Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Points Earned</Label>
              <Input
                type="number"
                min="0"
                value={pointsEarned}
                onChange={(e) => setPointsEarned(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Points Possible</Label>
              <Input
                type="number"
                min="0"
                value={pointsPossible}
                onChange={(e) => setPointsPossible(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label>Notes (optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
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
