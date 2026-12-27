import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import {
  api,
  type CourseRecord,
  type Enrollment,
  type Subject,
  type SubjectNote,
  type UnrecordedEnrollment,
} from "@/lib/api"
import { formatMinutes } from "@/lib/format"
import { toDateString } from "@/lib/dates"
import { LEVEL_LABELS, versionCredit, versionGrade } from "@/lib/records"
import { Badge } from "@/components/ui/badge"
import { FinaliseDialog } from "@/components/FinaliseDialog"
import { RecordVersionsDialog } from "@/components/RecordVersionsDialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/components/ActionMenu"
import { NoteDialog } from "@/components/NoteDialog"
import { NoteList } from "@/components/NoteList"
import { useDeleted } from "@/lib/undo"

// A finalised record shows what was frozen; any other, the work as it stands.
function recordFacts(record: CourseRecord, subject: string | undefined): string {
  const official = record.official
  const minutes = official ? official.minutes_logged : record.minutes_logged
  const derived =
    record.grade_percentage != null
      ? `grade ${record.grade_percentage}%${
          record.grade_letter ? ` (${record.grade_letter})` : ""
        }`
      : null
  return [
    subject,
    `completed ${official ? official.completion_date : record.completion_date}`,
    minutes > 0 ? formatMinutes(minutes) : null,
    official ? versionGrade(official) : derived,
    official ? versionCredit(official) : null,
    official?.level ? LEVEL_LABELS[official.level] : null,
    record.transcript_year ? `listed under ${record.transcript_year}` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

export function Courses() {
  const { activeStudent } = useStudents()
  const [records, setRecords] = useState<CourseRecord[]>([])
  const [unrecorded, setUnrecorded] = useState<UnrecordedEnrollment[]>([])
  const [notes, setNotes] = useState<SubjectNote[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [finalising, setFinalising] = useState<CourseRecord | null>(null)
  const [history, setHistory] = useState<CourseRecord | null>(null)

  const reload = useCallback(() => {
    if (!activeStudent) return
    api.courseRecords.list(activeStudent.id).then(setRecords)
    api.courseRecords.unrecorded(activeStudent.id).then(setUnrecorded)
    api.subjectNotes.list(activeStudent.id).then(setNotes)
    api.subjects.list(activeStudent.family_id).then(setSubjects)
    api.enrollments.list(activeStudent.id).then(setEnrollments)
  }, [activeStudent])

  useEffect(() => {
    reload()
  }, [reload])

  const deleted = useDeleted()

  if (!activeStudent) return null

  const subjectName = (id: string) => subjects.find((s) => s.id === id)?.name

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to save")
    }
  }

  function rename(record: CourseRecord) {
    const title = window.prompt("Course name", record.title)?.trim()
    if (title) run(() => api.courseRecords.update(record.id, { title }))
  }

  // Left blank, the record goes back to the year it was completed in.
  function setYear(record: CourseRecord) {
    const year = window.prompt(
      `Year on the transcript (blank for ${record.default_transcript_year})`,
      record.transcript_year ?? record.default_transcript_year,
    )
    if (year === null) return
    run(() => api.courseRecords.update(record.id, { transcript_year: year.trim() || null }))
  }

  function remove(record: CourseRecord) {
    const official = record.official
      ? " Its finalised versions are removed with it. Archived reports are kept."
      : ""
    if (!window.confirm(`Remove the course record "${record.title}"?${official}`)) return
    run(() => api.courseRecords.delete(record.id))
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Course records</h2>
      <Card>
        <CardContent>
          {records.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No courses recorded yet. A finished curriculum can be recorded as a course.
            </p>
          ) : (
            <ul className="flex flex-col divide-y">
              {records.map((record) => (
                <li key={record.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0 break-words">
                    <p className="font-medium">{record.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {recordFacts(record, subjectName(record.subject_id))}
                    </p>
                    <p className="text-xs text-muted-foreground">{record.curriculum_name}</p>
                    {record.official && (
                      <p className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
                        <Badge variant="secondary">Official</Badge>
                        Finalised {toDateString(new Date(record.official.finalised_at))}
                        {record.changed_since_finalised && (
                          <Badge variant="outline">Changed since finalised</Badge>
                        )}
                      </p>
                    )}
                  </div>
                  <ActionMenu
                    label={`Actions for ${record.title}`}
                    actions={[
                      ...(record.can_finalise
                        ? [
                            {
                              label: record.official ? "Finalise again…" : "Finalise…",
                              onSelect: () => setFinalising(record),
                            },
                          ]
                        : []),
                      ...(record.official
                        ? [
                            { label: "Transcript year…", onSelect: () => setYear(record) },
                            { label: "Finalised versions", onSelect: () => setHistory(record) },
                          ]
                        : []),
                      { label: "Rename", onSelect: () => rename(record) },
                      { label: "Remove", onSelect: () => remove(record), destructive: true },
                    ]}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {finalising && (
        <FinaliseDialog record={finalising} onSaved={reload} onClose={() => setFinalising(null)} />
      )}
      {history && <RecordVersionsDialog record={history} onClose={() => setHistory(null)} />}

      {unrecorded.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Finished curricula without a record</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {unrecorded.map((row) => (
                <li
                  key={row.enrollment_id}
                  className="flex items-center justify-between gap-2 py-2"
                >
                  <div className="min-w-0 break-words">
                    <p>{row.curriculum_name}</p>
                    <p className="text-sm text-muted-foreground">
                      {row.completion_date ? `Completed ${row.completion_date} · ` : ""}
                      records as {row.suggested_title}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Create record for ${row.curriculum_name}`}
                    onClick={() => run(() => api.courseRecords.create(row.enrollment_id))}
                  >
                    Create record
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card role="region" aria-label="Subject notes">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Subject notes</CardTitle>
          <NoteDialog
            studentId={activeStudent.id}
            subjects={subjects}
            enrollments={enrollments}
            onSaved={reload}
          />
        </CardHeader>
        <CardContent>
          {notes.every((n) => deleted(`note:${n.id}`)) ? (
            <p className="text-sm text-muted-foreground">No notes yet.</p>
          ) : (
            <NoteList
              notes={notes}
              subjects={subjects}
              enrollments={enrollments}
              onChanged={reload}
            />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
