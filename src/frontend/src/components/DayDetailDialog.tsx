import { useEffect, useState } from "react"
import {
  api,
  type Assessment,
  type Enrollment,
  type InstructionRecord,
  type SchoolDay,
  type SchoolDayStatus,
  type Subject,
} from "@/lib/api"
import { STATUS_LABELS, SCHOOL_DAY_STATUSES } from "@/lib/schoolDayStatus"
import { formatMinutes } from "@/lib/format"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { LogActivityDialog } from "@/components/LogActivityDialog"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { AssignmentList } from "@/components/AssignmentList"
import { AttachmentManager } from "@/components/AttachmentManager"
import { ActionMenu } from "@/components/ActionMenu"
import { MoveActivityDialog } from "@/components/MoveActivityDialog"

interface DayDetailDialogProps {
  date: string
  studentId: string
  familyId: string
  schoolYearId: string
  schoolDay: SchoolDay | undefined
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}

export function DayDetailDialog({
  date,
  studentId,
  familyId,
  schoolYearId,
  schoolDay,
  open,
  onOpenChange,
  onChanged,
}: DayDetailDialogProps) {
  const [records, setRecords] = useState<InstructionRecord[]>([])
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [savingStatus, setSavingStatus] = useState(false)
  const [logDialogOpen, setLogDialogOpen] = useState(false)
  const [editing, setEditing] = useState<InstructionRecord>()
  const [moving, setMoving] = useState<InstructionRecord>()

  useEffect(() => {
    if (!open || !schoolDay) {
      setRecords([])
      return
    }
    api.instructionRecords.list(schoolDay.id).then(setRecords)
  }, [open, schoolDay])

  // Assessments are keyed by student + date, not by SchoolDay, so a test logged on a
  // day with no SchoolDay row yet (e.g. a weekend never marked instructional) still
  // needs to show up here.
  const reloadAssessments = () => {
    if (!open) return
    api.assessments.list(studentId, date).then(setAssessments)
    onChanged()
  }

  useEffect(() => {
    if (!open) return
    api.assessments.list(studentId, date).then(setAssessments)
  }, [open, studentId, date])

  useEffect(() => {
    if (!open) return
    api.subjects.list(familyId).then(setSubjects)
  }, [open, familyId])

  useEffect(() => {
    if (!open) return
    api.enrollments.list(studentId).then(setEnrollments)
  }, [open, studentId])

  // The curriculum and lesson an activity is linked to.
  function linkLabel(record: InstructionRecord) {
    const name = enrollments.find((e) => e.id === record.enrollment_id)?.name
    if (!name) return ""
    return record.lesson_number != null ? `${name} · Lesson ${record.lesson_number}` : name
  }

  async function handleStatusChange(status: SchoolDayStatus) {
    setSavingStatus(true)
    try {
      if (schoolDay) {
        await api.schoolDays.update(schoolDay.id, { status })
      } else {
        await api.schoolDays.create({ school_year_id: schoolYearId, date, status })
      }
      onChanged()
    } finally {
      setSavingStatus(false)
    }
  }

  async function handleDeleteRecord(id: string) {
    if (!window.confirm("Remove this activity?")) return
    await api.instructionRecords.delete(id)
    setRecords((prev) => prev.filter((r) => r.id !== id))
    onChanged()
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{date}</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <Select
              value={schoolDay?.status ?? ""}
              onValueChange={(value) => handleStatusChange(value as SchoolDayStatus)}
              disabled={savingStatus}
            >
              <SelectTrigger aria-label="Day status">
                <SelectValue placeholder="Set status" />
              </SelectTrigger>
              <SelectContent>
                {SCHOOL_DAY_STATUSES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {schoolDay ? (
              records.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activities logged.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {records.map((record) => (
                    <li key={record.id} className="flex flex-col gap-1 pointer-coarse:gap-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0">
                          {record.completed ? "✓" : "○"} {record.activity_description ?? "Activity"}
                          {record.duration_minutes != null ? ` (${formatMinutes(record.duration_minutes)})` : ""}
                          {linkLabel(record) && (
                            <span className="block text-xs text-muted-foreground">
                              {linkLabel(record)}
                            </span>
                          )}
                        </span>
                        <ActionMenu
                          label={`Actions for ${record.activity_description ?? "activity"}`}
                          actions={[
                            { label: "Edit", onSelect: () => setEditing(record) },
                            { label: "Move to date…", onSelect: () => setMoving(record) },
                            { label: "Remove", onSelect: () => handleDeleteRecord(record.id), destructive: true },
                          ]}
                        />
                      </div>
                      <AttachmentManager associatedType="instruction_record" associatedId={record.id} />
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <p className="text-sm text-muted-foreground">
                Nothing recorded for this day yet.
              </p>
            )}

            <div className="flex flex-col gap-2 pointer-coarse:gap-4 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-muted-foreground">Assignments</span>
                <AssignmentDialog
                  studentId={studentId}
                  subjects={subjects}
                  enrollments={enrollments}
                  doneOn={date}
                  onSaved={reloadAssessments}
                  trigger={
                    <Button size="sm" variant="outline">
                      + Log Assignment
                    </Button>
                  }
                />
              </div>
              {assessments.length === 0 ? (
                <p className="text-sm text-muted-foreground">No assignments done.</p>
              ) : (
                <AssignmentList
                  assignments={assessments}
                  subjects={subjects}
                  enrollments={enrollments}
                  onChanged={reloadAssessments}
                  showDate={false}
                />
              )}
            </div>
          </div>

          <DialogFooter>
            <Button onClick={() => setLogDialogOpen(true)}>+ Log Activity</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {moving && (
        <MoveActivityDialog
          record={moving}
          date={date}
          onClose={() => setMoving(undefined)}
          onMoved={() => {
            setRecords((prev) => prev.filter((r) => r.id !== moving.id))
            onChanged()
          }}
        />
      )}

      <LogActivityDialog
        date={date}
        record={editing}
        open={logDialogOpen || editing !== undefined}
        onOpenChange={(next) => {
          setLogDialogOpen(next)
          if (!next) setEditing(undefined)
        }}
        onLogged={() => {
          onChanged()
          // Completing a lesson moves on the curriculum's next one.
          api.enrollments.list(studentId).then(setEnrollments)
          if (schoolDay) api.instructionRecords.list(schoolDay.id).then(setRecords)
        }}
      />
    </>
  )
}
