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
import { FinaliseDialog } from "@/components/FinaliseDialog"
import { RecordVersionsDialog } from "@/components/RecordVersionsDialog"
import { Card, CardContent } from "@/components/ui/card"
import { ACTION_ACCENT, Group, Pill, ROW, RowText, Section } from "@/components/ui/page"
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
    <>
      <Section title="Course records" label="Course records">
        <Group>
          {records.length === 0 && (
            <li className={`${ROW} text-muted-foreground`}>
              No courses recorded yet. A finished curriculum can be recorded as a course.
            </li>
          )}
          {records.map((record) => (
            <li key={record.id} className="flex items-center gap-2 py-2 pr-2 pl-4">
              <div className="min-w-0 flex-1 break-words">
                <p className="font-semibold">{record.title}</p>
                <p className="text-[13px] text-muted-foreground">
                  {recordFacts(record, subjectName(record.subject_id))}
                </p>
                <p className="text-[13px] text-muted-foreground">{record.curriculum_name}</p>
                {record.official && (
                  <p className="flex flex-wrap items-center gap-2 pt-1 text-[13px] text-muted-foreground">
                    <Pill tone="accent">Official</Pill>
                    Finalised {toDateString(new Date(record.official.finalised_at))}
                    {record.changed_since_finalised && <Pill tone="warn">Changed since finalised</Pill>}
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
        </Group>
        {unrecorded.length > 0 && (
          <>
            <Group aria-label="Finished curricula without a record">
              {unrecorded.map((row) => (
                <li key={row.enrollment_id} className={`${ROW} flex-wrap`}>
                  <RowText
                    title={row.curriculum_name}
                    detail={`${row.completion_date ? `Completed ${row.completion_date} · ` : ""}records as ${row.suggested_title}`}
                  />
                  <button
                    type="button"
                    className={ACTION_ACCENT}
                    aria-label={`Create record for ${row.curriculum_name}`}
                    onClick={() => run(() => api.courseRecords.create(row.enrollment_id))}
                  >
                    Create record
                  </button>
                </li>
              ))}
            </Group>
            <p className="px-4 text-[13px] text-muted-foreground">
              Finished curricula can become records any time, one tap each.
            </p>
          </>
        )}
      </Section>

      {finalising && (
        <FinaliseDialog record={finalising} onSaved={reload} onClose={() => setFinalising(null)} />
      )}
      {history && <RecordVersionsDialog record={history} onClose={() => setHistory(null)} />}

      <Section title="Subject notes" label="Subject notes">
        {notes.every((n) => deleted(`note:${n.id}`)) ? (
          <Card>
            <CardContent className="text-muted-foreground">No notes yet.</CardContent>
          </Card>
        ) : (
          <NoteList
            notes={notes}
            subjects={subjects}
            enrollments={enrollments}
            onChanged={reload}
          />
        )}
        <div>
          <NoteDialog
            studentId={activeStudent.id}
            subjects={subjects}
            enrollments={enrollments}
            onSaved={reload}
          />
        </div>
      </Section>
    </>
  )
}
