import { useEffect, useState, type ReactNode } from "react"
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
import { Draggable } from "@/components/Draggable"
import { GROUP, Group, ROW, SubjectTile } from "@/components/ui/page"
import { formatDay } from "@/lib/dates"
import { Plus } from "lucide-react"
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
  // Whether activities can be dragged onto days of the calendar.
  draggable: boolean
  // Further buttons under the day.
  actions?: ReactNode
  onChanged: () => void
}

export function DayDetail({
  date,
  studentId,
  familyId,
  schoolYearId,
  schoolDay,
  draggable,
  actions,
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

  const subjectOf = (id: string) => subjects.find((s) => s.id === id)

  function summary(record: InstructionRecord) {
    const subject = subjectOf(record.subject_id)?.name
    const link = linkLabel(record)
    return (
      <span className="flex min-w-0 items-center gap-3">
        <SubjectTile name={subject ?? "Activity"} color={subjectOf(record.subject_id)?.color} />
        <span className="min-w-0 flex-1 break-words">
          <span className="block font-semibold">{record.activity_description ?? subject}</span>
          {record.activity_description && subject && (
            <span className="block text-[13px] text-muted-foreground">{subject}</span>
          )}
          {link && <span className="block text-[13px] text-muted-foreground">{link}</span>}
          {!record.completed && (
            <span className="block text-[13px] text-muted-foreground">Not completed</span>
          )}
        </span>
        {record.duration_minutes != null && (
          <span className="shrink-0 text-[15px] text-muted-foreground tabular-nums">
            {formatMinutes(record.duration_minutes)}
          </span>
        )}
      </span>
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

  return (
    <>
      <section aria-label={date} className="flex flex-col gap-2">
        <h2 className="px-4 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
          {formatDay(date)}
        </h2>

        <div className={GROUP}>
          <div className={`${ROW} justify-between`}>
            <span className="font-semibold">Day status</span>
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
          </div>
        </div>

        <Group>
          {!schoolDay ? (
            <li className={`${ROW} text-muted-foreground`}>Nothing recorded for this day yet.</li>
          ) : shownRecords.length === 0 ? (
            <li className={`${ROW} text-muted-foreground`}>No activities logged.</li>
          ) : (
            shownRecords.map((record) => (
              <li key={record.id} className="flex flex-col py-2 pr-2 pl-4">
                <div className="flex items-center gap-2">
                  {draggable ? (
                    // Dragged from here onto a day of the calendar.
                    <Draggable
                      dragId={`activity:${record.id}`}
                      label={record.activity_description ?? "activity"}
                      className="flex-1"
                    >
                      {summary(record)}
                    </Draggable>
                  ) : (
                    <span className="min-w-0 flex-1">{summary(record)}</span>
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
                <div className="-mt-1.5 pl-11">
                  <AttachmentManager associatedType="instruction_record" associatedId={record.id} />
                </div>
              </li>
            ))
          )}
        </Group>

        {shownAssessments.length > 0 && (
          <AssignmentList
            assignments={assessments}
            subjects={subjects}
            enrollments={enrollments}
            onChanged={reloadAssessments}
            showDate={false}
          />
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setLogDialogOpen(true)}>
            <Plus />
            Log time
          </Button>
          <AssignmentDialog
            studentId={studentId}
            subjects={subjects}
            enrollments={enrollments}
            doneOn={date}
            onSaved={reloadAssessments}
            trigger={
              <Button variant="outline">
                <Plus />
                Test or assignment
              </Button>
            }
          />
          {actions}
        </div>
      </section>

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
