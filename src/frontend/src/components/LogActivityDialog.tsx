import { useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type InstructionRecord, type Subject } from "@/lib/api"
import { useCurriculumChoice } from "@/lib/useCurriculumChoice"
import { CurriculumSelect } from "@/components/CurriculumSelect"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { DurationInput } from "@/components/DurationInput"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface LogActivityDialogProps {
  date: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onLogged: () => void
  // Edited when given; otherwise a new activity is logged.
  record?: InstructionRecord
  // What a new activity starts with.
  preset?: {
    subjectId: string
    enrollmentId: string
    activityDescription?: string
    durationMinutes?: number | null
    startTime?: string | null
  }
}

export function LogActivityDialog({
  date,
  open,
  onOpenChange,
  onLogged,
  record,
  preset,
}: LogActivityDialogProps) {
  const { activeStudent } = useStudents()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [subjectId, setSubjectId] = useState<string>("")
  const [activityDescription, setActivityDescription] = useState("")
  const [durationMinutes, setDurationMinutes] = useState("")
  const [completed, setCompleted] = useState(true)
  const [notes, setNotes] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lessonNumber, setLessonNumber] = useState<number | null>(null)
  // An activity being edited keeps its curriculum until the subject is changed.
  const [subjectChanged, setSubjectChanged] = useState(false)
  const { choices, enrollmentId, setEnrollmentId } = useCurriculumChoice(
    activeStudent?.id,
    subjectId,
    open,
    (!record && !preset) || subjectChanged,
  )
  const enrollment = choices.find((e) => e.id === enrollmentId)
  // The lesson an edited activity is linked to, or else the next outstanding one.
  const offeredLesson =
    record?.lesson_number != null && record.enrollment_id === enrollmentId
      ? record.lesson_number
      : (enrollment?.next_lesson ?? null)

  function chooseCurriculum(id: string) {
    // Text filled in for a lesson goes with the lesson.
    if (lessonNumber != null) {
      const filled = lessonText(lessonNumber)
      setActivityDescription((text) => (text === filled ? "" : text))
    }
    setEnrollmentId(id)
    setLessonNumber(null)
  }

  function lessonText(number: number) {
    return `${enrollment?.name} Lesson ${number}`
  }

  // A lesson is linked only when its chip is pressed.
  function toggleLesson(number: number) {
    const linking = lessonNumber !== number
    setLessonNumber(linking ? number : null)
    setActivityDescription((text) => {
      if (linking) return text || lessonText(number)
      return text === lessonText(number) ? "" : text
    })
  }

  useEffect(() => {
    if (!open || !activeStudent) return
    setSubjectId(record?.subject_id ?? preset?.subjectId ?? "")
    setSubjectChanged(false)
    setEnrollmentId(record?.enrollment_id ?? preset?.enrollmentId ?? "")
    setLessonNumber(record?.lesson_number ?? null)
    setActivityDescription(record?.activity_description ?? preset?.activityDescription ?? "")
    setDurationMinutes(
      (record ? record.duration_minutes : preset?.durationMinutes)?.toString() ?? "",
    )
    setCompleted(record?.completed ?? true)
    setNotes(record?.notes ?? "")
    setError(null)
    api.subjects.list(activeStudent.family_id).then(setSubjects)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeStudent, record, setEnrollmentId])

  async function handleSave() {
    if (!activeStudent || !subjectId) return
    setSaving(true)
    setError(null)
    try {
      if (record) {
        await api.instructionRecords.update(record.id, {
          subject_id: subjectId,
          enrollment_id: enrollmentId || null,
          lesson_number: lessonNumber,
          activity_description: activityDescription || null,
          duration_minutes: durationMinutes ? Number(durationMinutes) : null,
          completed,
          notes: notes || null,
        })
      } else {
        await api.quickLog.create({
          student_id: activeStudent.id,
          subject_id: subjectId,
          enrollment_id: enrollmentId || undefined,
          lesson_number: lessonNumber ?? undefined,
          date,
          activity_description: activityDescription || undefined,
          duration_minutes: durationMinutes ? Number(durationMinutes) : undefined,
          start_time: preset?.startTime ?? undefined,
          completed,
          notes: notes || undefined,
        })
      }
      onLogged()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {record ? "Edit Activity" : "Log School"} — {date}
          </DialogTitle>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="subject">Subject</Label>
            <Select
              value={subjectId}
              onValueChange={(value) => {
                setSubjectId(value)
                setSubjectChanged(true)
                chooseCurriculum("")
              }}
            >
              <SelectTrigger id="subject">
                <SelectValue placeholder="Select a subject" />
              </SelectTrigger>
              <SelectContent>
                {subjects.map((subject) => (
                  <SelectItem key={subject.id} value={subject.id}>
                    {subject.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <CurriculumSelect choices={choices} value={enrollmentId} onChange={chooseCurriculum} />

          {offeredLesson != null && (
            <Button
              type="button"
              size="sm"
              variant={lessonNumber === offeredLesson ? "default" : "outline"}
              aria-pressed={lessonNumber === offeredLesson}
              className="self-start rounded-full pointer-coarse:min-h-11"
              onClick={() => toggleLesson(offeredLesson)}
            >
              Log as Lesson {offeredLesson}
            </Button>
          )}

          <div className="flex flex-col gap-2">
            <Label htmlFor="activity">Activity</Label>
            <Input
              id="activity"
              placeholder="e.g. Saxon Math Lesson 38"
              value={activityDescription}
              onChange={(e) => setActivityDescription(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Duration</Label>
            <DurationInput valueMinutes={durationMinutes} onChange={setDurationMinutes} idPrefix="duration" />
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="completed"
              checked={completed}
              onCheckedChange={(checked) => setCompleted(checked === true)}
            />
            <Label htmlFor="completed">Completed</Label>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!subjectId || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
