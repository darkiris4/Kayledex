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
import { ENROLLMENT_STATUS_LABELS, reviewAction } from "@/lib/enrollments"
import { gradeName } from "@/lib/gradeLevels"
import { formatMinutes } from "@/lib/format"
import { useCompletionReview } from "@/lib/useCompletionReview"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Group, PageHeader, Screen, Section } from "@/components/ui/page"
import { AddCurriculumDialog } from "@/components/AddCurriculumDialog"
import { CompletionReviewDialog } from "@/components/CompletionReviewDialog"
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

  const gradeLevel = (e: Enrollment) => library.find((c) => c.id === e.curriculum_id)?.grade_level
  const logged = (subjectId: string) =>
    own.filter((e) => e.subject_id === subjectId).reduce((sum, e) => sum + e.minutes_logged, 0)
  const ready = active.find((e) => e.review_due || reviewAction(e, () => {})[0]?.label === "Completion review…")

  function row(enrollment: Enrollment, details?: (string | undefined)[]) {
    const subject = subjects.find((s) => s.id === enrollment.subject_id)
    return (
      <CurriculumRow
        key={enrollment.id}
        enrollment={enrollment}
        subject={subject ?? { name: enrollment.name }}
        gradeLevel={gradeLevel(enrollment)}
        details={details}
        toDo={
          assignments.filter((a) => a.enrollment_id === enrollment.id && a.status === "todo").length
        }
      />
    )
  }

  return (
    <Screen>
      <PageHeader
        title="Learning"
        sub={[activeStudent.name, activeStudent.grade_level && `expected ${gradeName(activeStudent.grade_level)}`]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <AddCurriculumDialog
            familyId={activeStudent.family_id}
            studentId={activeStudent.id}
            subjects={subjects}
            library={library}
            onAdded={reload}
          />
        }
      />

      {own.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground">No curricula yet.</CardContent>
        </Card>
      )}

      {ready && (
        <div className="flex flex-wrap items-center gap-x-2 rounded-[14px] bg-soft px-4 py-1.5 text-primary">
          <p>
            <b className="break-words">{ready.name}</b> has nothing outstanding.
          </p>
          <Button variant="link" className="px-1 underline" onClick={() => review(ready)}>
            Review completion
          </Button>
        </div>
      )}

      {groups.map(({ subject, enrollments }) => (
        <Section
          key={subject.id}
          label={subject.name}
          title={subject.name}
          aside={`${formatMinutes(logged(subject.id))} logged`}
        >
          <Group>{enrollments.map((e) => row(e))}</Group>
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
        </Section>
      ))}

      {others.length > 0 && (
        <Section label="Not active" title={others.every((e) => e.status === "completed") ? "Finished" : "Not active"}>
          <Group>
            {others.map((e) =>
              row(e, [
                e.status === "completed" ? undefined : ENROLLMENT_STATUS_LABELS[e.status],
                subjectName(e.subject_id),
              ]),
            )}
          </Group>
        </Section>
      )}

      <p className="px-4 text-[13px] text-muted-foreground">
        Each curriculum keeps its own progress and grade. A subject's time adds up; its grades never
        do.
      </p>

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
    </Screen>
  )
}
