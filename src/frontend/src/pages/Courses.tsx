import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import {
  api,
  type CourseRecord,
  type Subject,
  type SubjectNote,
  type UnrecordedEnrollment,
} from "@/lib/api"
import { formatMinutes } from "@/lib/format"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/components/ActionMenu"

export function Courses() {
  const { activeStudent } = useStudents()
  const [records, setRecords] = useState<CourseRecord[]>([])
  const [unrecorded, setUnrecorded] = useState<UnrecordedEnrollment[]>([])
  const [notes, setNotes] = useState<SubjectNote[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])

  const reload = useCallback(() => {
    if (!activeStudent) return
    api.courseRecords.list(activeStudent.id).then(setRecords)
    api.courseRecords.unrecorded(activeStudent.id).then(setUnrecorded)
    api.subjectNotes.list(activeStudent.id).then(setNotes)
    api.subjects.list(activeStudent.family_id).then(setSubjects)
  }, [activeStudent])

  useEffect(() => {
    reload()
  }, [reload])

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
    if (title) run(() => api.courseRecords.update(record.id, title))
  }

  function remove(record: CourseRecord) {
    if (!window.confirm(`Remove the course record "${record.title}"?`)) return
    run(() => api.courseRecords.delete(record.id))
  }

  function editNote(note: SubjectNote) {
    const text = window.prompt("Note", note.text)?.trim()
    if (text) run(() => api.subjectNotes.update(note.id, text))
  }

  function removeNote(note: SubjectNote) {
    if (!window.confirm("Delete this note?")) return
    run(() => api.subjectNotes.delete(note.id))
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
                      {[
                        subjectName(record.subject_id),
                        `completed ${record.completion_date}`,
                        record.minutes_logged > 0 ? formatMinutes(record.minutes_logged) : null,
                        record.grade_percentage != null
                          ? `grade ${record.grade_percentage}%${
                              record.grade_letter ? ` (${record.grade_letter})` : ""
                            }`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="text-xs text-muted-foreground">{record.curriculum_name}</p>
                  </div>
                  <ActionMenu
                    label={`Actions for ${record.title}`}
                    actions={[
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

      {notes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Subject notes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {notes.map((note) => (
                <li key={note.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0 break-words">
                    <p>{note.text}</p>
                    <p className="text-sm text-muted-foreground">
                      {[subjectName(note.subject_id), note.date].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <ActionMenu
                    label={`Actions for note of ${note.date}`}
                    actions={[
                      { label: "Edit", onSelect: () => editNote(note) },
                      { label: "Delete", onSelect: () => removeNote(note), destructive: true },
                    ]}
                  />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
