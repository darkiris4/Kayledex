import { useEffect, useMemo, useState } from "react"
import {
  api,
  type AssessmentType,
  type AssignmentTemplate,
  type Enrollment,
  type Subject,
} from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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

const ASSESSMENT_TYPES: AssessmentType[] = ["assignment", "quiz", "test", "project", "oral", "other"]

interface AddAssessmentDialogProps {
  studentId: string
  subjects: Subject[]
  enrollments: Enrollment[]
  onAdded: () => void
  defaultDate?: string
  trigger?: React.ReactNode
  // Fills the dialog from a lesson's assignment template; needs a single enrollment.
  template?: AssignmentTemplate & { lessonNumber: number }
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function AddAssessmentDialog({
  studentId,
  subjects,
  enrollments,
  onAdded,
  defaultDate,
  trigger,
  template,
  open: controlledOpen,
  onOpenChange,
}: AddAssessmentDialogProps) {
  const { open, setOpen, controlled } = useDialogState(controlledOpen, onOpenChange)
  const [subjectId, setSubjectId] = useState("")
  const [enrollmentId, setEnrollmentId] = useState("")
  const [name, setName] = useState("")
  const [date, setDate] = useState(() => defaultDate ?? toDateString(new Date()))
  const [type, setType] = useState<AssessmentType>("assignment")
  const [pointsEarned, setPointsEarned] = useState("")
  const [pointsPossible, setPointsPossible] = useState("")
  const [saving, setSaving] = useState(false)

  // The dialog stays mounted between entries, so the date and type are reset on opening.
  useEffect(() => {
    if (!open) return
    setDate(defaultDate ?? toDateString(new Date()))
    setType(template?.type ?? "assignment")
    if (!template) return
    setName(template.name)
    setPointsEarned("")
    setPointsPossible(template.points_possible?.toString() ?? "")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultDate])

  // Each curriculum is graded on its own, so the assessment is tied to one of them and
  // not just to its subject, for the report card to find it.
  const enrollmentsForSubject = useMemo(
    () => enrollments.filter((e) => e.subject_id === subjectId),
    [enrollments, subjectId],
  )

  useEffect(() => {
    setEnrollmentId("")
  }, [subjectId])

  const selectedSubjectId = template ? enrollments[0].subject_id : subjectId
  const selectedEnrollmentId = template ? enrollments[0].id : enrollmentId

  async function handleSave() {
    if (!selectedSubjectId || !selectedEnrollmentId || !name) return
    setSaving(true)
    try {
      await api.assessments.create({
        student_id: studentId,
        subject_id: selectedSubjectId,
        enrollment_id: selectedEnrollmentId,
        lesson_number: template?.lessonNumber,
        name,
        date,
        type,
        points_earned: pointsEarned ? Number(pointsEarned) : undefined,
        points_possible: pointsPossible ? Number(pointsPossible) : undefined,
      })
      setName("")
      setPointsEarned("")
      setPointsPossible("")
      setOpen(false)
      onAdded()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          {trigger ?? <Button size="sm">+ Add Assessment</Button>}
        </DialogTrigger>
      )}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Assessment</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {!template && (
            <>
              <div className="flex flex-col gap-2">
                <Label>Subject</Label>
                <Select value={subjectId} onValueChange={setSubjectId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a subject" />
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
                <Label>Curriculum</Label>
                <Select
                  value={enrollmentId}
                  onValueChange={setEnrollmentId}
                  disabled={!subjectId || enrollmentsForSubject.length === 0}
                >
                  <SelectTrigger>
                    <SelectValue
                      placeholder={
                        !subjectId
                          ? "Select a subject first"
                          : enrollmentsForSubject.length === 0
                            ? "No curricula yet for this subject"
                            : "Select a curriculum"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {enrollmentsForSubject.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.name}
                        {e.status !== "active"
                          ? ` (${ENROLLMENT_STATUS_LABELS[e.status].toLowerCase()})`
                          : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {subjectId && enrollmentsForSubject.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    Add a curriculum for this subject on the Learning page before logging an
                    assessment.
                  </p>
                )}
              </div>
            </>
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
              <Label>Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as AssessmentType)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSESSMENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t[0].toUpperCase() + t.slice(1)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Points Earned</Label>
              <Input
                type="number"
                value={pointsEarned}
                onChange={(e) => setPointsEarned(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Points Possible</Label>
              <Input
                type="number"
                value={pointsPossible}
                onChange={(e) => setPointsPossible(e.target.value)}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!selectedSubjectId || !selectedEnrollmentId || !name || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
