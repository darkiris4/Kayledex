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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Draggable } from "@/components/Draggable"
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
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"

interface DayDetailProps {
  date: string
  studentId: string
  familyId: string
  schoolYearId: string
  schoolDay: SchoolDay | undefined
  // In a panel beside the calendar, or else in a dialog that closes with onClose.
  panel: boolean
  onClose: () => void
  onChanged: () => void
}

export function DayDetail({
  date,
  studentId,
  familyId,
  schoolYearId,
  schoolDay,
  panel,
  onClose,
  onChanged,
}: DayDetailProps) {
  const [records, setRecords] = useState<InstructionRecord[]>([])
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [savingStatus, setSavingStatus] = useState(false)
  const [logDialogOpen, setLogDialogOpen] = useState(false)
  const [editing, setEditing] = useState<InstructionRecord>()
  const [moving, setMoving] = useState<InstructionRecord>()

  useEffect(() => {
    if (!schoolDay) {
      setRecords([])
      return
    }
    api.instructionRecords.list(schoolDay.id).then(setRecords)
  }, [schoolDay])

  // Assessments are keyed by student + date, not by SchoolDay, so a test logged on a
  // day with no SchoolDay row yet (e.g. a weekend never marked instructional) still
  // needs to show up here.
  const reloadAssessments = () => {
    api.assessments.list(studentId, date).then(setAssessments)
    onChanged()
  }

  useEffect(() => {
    api.assessments.list(studentId, date).then(setAssessments)
  }, [studentId, date])

  useEffect(() => {
    api.subjects.list(familyId).then(setSubjects)
  }, [familyId])

  useEffect(() => {
    api.enrollments.list(studentId).then(setEnrollments)
  }, [studentId])

  // The curriculum and lesson an activity is linked to.
  function linkLabel(record: InstructionRecord) {
    const name = enrollments.find((e) => e.id === record.enrollment_id)?.name
    if (!name) return ""
    return record.lesson_number != null ? `${name} · Lesson ${record.lesson_number}` : name
  }

  const deleted = useDeleted()
  const shownRecords = records.filter((r) => !deleted(`activity:${r.id}`))
  const shownAssessments = assessments.filter((a) => !deleted(`assignment:${a.id}`))

  function summary(record: InstructionRecord) {
    return (
      <>
        {record.completed ? "✓" : "○"} {record.activity_description ?? "Activity"}
        {record.duration_minutes != null ? ` (${formatMinutes(record.duration_minutes)})` : ""}
        {linkLabel(record) && (
          <span className="block text-xs text-muted-foreground">{linkLabel(record)}</span>
        )}
      </>
    )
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

  function handleDeleteRecord(id: string) {
    deleteWithUndo({
      key: `activity:${id}`,
      message: "Activity removed",
      remove: () => api.instructionRecords.delete(id),
    })
  }

  useOnDeleted(() => {
    if (schoolDay) api.instructionRecords.list(schoolDay.id).then(setRecords)
    onChanged()
  })

  const logButton = <Button onClick={() => setLogDialogOpen(true)}>+ Log Activity</Button>
  const body = (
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
            shownRecords.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activities logged.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {shownRecords.map((record) => (
                  <li key={record.id} className="flex flex-col gap-1 pointer-coarse:gap-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      {panel ? (
                        // Dragged from here onto a day of the calendar.
                        <Draggable
                          dragId={`activity:${record.id}`}
                          label={record.activity_description ?? "activity"}
                        >
                          {summary(record)}
                        </Draggable>
                      ) : (
                        <span className="min-w-0">{summary(record)}</span>
                      )}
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
            {shownAssessments.length === 0 ? (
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
  )

  return (
    <>
      {panel ? (
        <Card role="region" aria-label={date}>
          <CardHeader>
            <CardTitle className="text-base">{date}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {body}
            {logButton}
          </CardContent>
        </Card>
      ) : (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{date}</DialogTitle>
            </DialogHeader>
            {body}
            <DialogFooter>{logButton}</DialogFooter>
          </DialogContent>
        </Dialog>
      )}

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
