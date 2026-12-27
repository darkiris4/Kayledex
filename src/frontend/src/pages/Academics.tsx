import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import {
  api,
  type Assessment,
  type Curriculum,
  type Enrollment,
  type EnrollmentStatus,
  type Subject,
  type SubjectNote,
} from "@/lib/api"
import { ENROLLMENT_STATUS_LABELS } from "@/lib/enrollments"
import { useCompletionReview } from "@/lib/useCompletionReview"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { AddCurriculumDialog } from "@/components/AddCurriculumDialog"
import { CompletionReviewDialog } from "@/components/CompletionReviewDialog"
import { CurriculumLibrary } from "@/components/CurriculumLibrary"
import { CurriculumRow } from "@/components/CurriculumRow"
import { SubjectNotes } from "@/components/SubjectNotes"
import { useOnDeleted } from "@/lib/undo"

const OTHER_STATUSES: EnrollmentStatus[] = ["planned", "paused", "completed", "set_aside"]

// The student's curricula: active ones by subject, then the rest.
export function Academics() {
  const { activeStudent } = useStudents()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [library, setLibrary] = useState<Curriculum[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [assignments, setAssignments] = useState<Assessment[]>([])
  const [notes, setNotes] = useState<SubjectNote[]>([])

  useEffect(() => {
    if (!activeStudent) return
    api.subjects.list(activeStudent.family_id).then(setSubjects)
    api.assessments.list(activeStudent.id).then(setAssignments)
  }, [activeStudent])

  const reload = useCallback(() => {
    if (!activeStudent) return
    api.curricula.list(activeStudent.family_id).then(setLibrary)
    api.enrollments.list(activeStudent.id).then(setEnrollments)
  }, [activeStudent])

  useEffect(() => {
    reload()
  }, [reload])

  useOnDeleted(reload)

  const reloadNotes = useCallback(() => {
    if (activeStudent) api.subjectNotes.list(activeStudent.id).then(setNotes)
  }, [activeStudent])

  useEffect(() => {
    reloadNotes()
  }, [reloadNotes])

  const own = enrollments.filter((e) => e.student_id === activeStudent?.id)
  const { reviewing, review, close } = useCompletionReview(own)

  if (!activeStudent) return null

  const subjectName = (id: string) => subjects.find((s) => s.id === id)?.name
  const active = own.filter((e) => e.status === "active")
  const groups = subjects
    .map((subject) => ({
      subject,
      enrollments: active.filter((e) => e.subject_id === subject.id),
    }))
    .filter((group) => group.enrollments.length > 0)
    .sort((a, b) => a.subject.name.localeCompare(b.subject.name))
  const others = own
    .filter((e) => e.status !== "active")
    .sort((a, b) => OTHER_STATUSES.indexOf(a.status) - OTHER_STATUSES.indexOf(b.status))

  async function remove(enrollment: Enrollment) {
    if (!window.confirm(`Remove "${enrollment.name}" from this student?`)) return
    try {
      await api.enrollments.delete(enrollment.id)
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to save")
    }
  }

  function row(enrollment: Enrollment, details?: (string | undefined)[]) {
    return (
      <CurriculumRow
        key={enrollment.id}
        enrollment={enrollment}
        details={details}
        toDo={
          assignments.filter((a) => a.enrollment_id === enrollment.id && a.status === "todo").length
        }
        onReview={() => review(enrollment)}
        onRemove={() => remove(enrollment)}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Curricula</h2>
        <AddCurriculumDialog
          familyId={activeStudent.family_id}
          studentId={activeStudent.id}
          subjects={subjects}
          library={library}
          onAdded={reload}
        />
      </div>

      {own.length === 0 && <p className="text-muted-foreground">No curricula yet.</p>}

      {groups.map(({ subject, enrollments }) => (
        <Card key={subject.id} role="region" aria-label={subject.name}>
          <CardHeader>
            <CardTitle className="text-base">{subject.name}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <ul className="flex flex-col divide-y">{enrollments.map((e) => row(e))}</ul>
            <SubjectNotes
              key={activeStudent.id}
              studentId={activeStudent.id}
              subjectId={subject.id}
              notes={notes.filter(
                (n) => n.subject_id === subject.id && n.student_id === activeStudent.id,
              )}
              subjects={subjects}
              enrollments={own}
              onChanged={reloadNotes}
            />
          </CardContent>
        </Card>
      ))}

      {others.length > 0 && (
        <Card role="region" aria-label="Not active">
          <CardHeader>
            <CardTitle className="text-base">Not active</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y">
              {others.map((e) =>
                row(e, [ENROLLMENT_STATUS_LABELS[e.status], subjectName(e.subject_id)]),
              )}
            </ul>
          </CardContent>
        </Card>
      )}

      <CurriculumLibrary library={library} subjects={subjects} onChanged={reload} />

      {reviewing && reviewing.student_id === activeStudent.id && (
        <CompletionReviewDialog
          key={reviewing.id}
          enrollment={reviewing}
          familyId={activeStudent.family_id}
          onChanged={() => {
            reload()
            reloadNotes()
          }}
          onClose={() => close(reload)}
        />
      )}
    </div>
  )
}
