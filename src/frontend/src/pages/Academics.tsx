import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import {
  api,
  type Assessment,
  type Curriculum,
  type Enrollment,
  type EnrollmentStatus,
  type Subject,
} from "@/lib/api"
import { useCompletionReview } from "@/lib/useCompletionReview"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { AddCurriculumDialog } from "@/components/AddCurriculumDialog"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { AssignmentList } from "@/components/AssignmentList"
import { CompletionReviewDialog } from "@/components/CompletionReviewDialog"
import { CurriculumLibrary } from "@/components/CurriculumLibrary"
import { EnrollmentCard } from "@/components/EnrollmentCard"

const STATUS_ORDER: EnrollmentStatus[] = ["active", "planned", "paused", "completed", "set_aside"]

export function Academics() {
  const { activeStudent } = useStudents()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [library, setLibrary] = useState<Curriculum[]>([])
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [assessments, setAssessments] = useState<Assessment[]>([])

  useEffect(() => {
    if (!activeStudent) return
    api.subjects.list(activeStudent.family_id).then(setSubjects)
  }, [activeStudent])

  const reloadCurricula = useCallback(() => {
    if (!activeStudent) return
    api.curricula.list(activeStudent.family_id).then(setLibrary)
    api.enrollments.list(activeStudent.id).then(setEnrollments)
  }, [activeStudent])

  const reloadAssessments = useCallback(() => {
    if (!activeStudent) return
    api.assessments.list(activeStudent.id).then(setAssessments)
  }, [activeStudent])

  // A score changes its curriculum's grade, so both are read again.
  const reloadWork = useCallback(() => {
    reloadAssessments()
    reloadCurricula()
  }, [reloadAssessments, reloadCurricula])

  useEffect(() => {
    reloadCurricula()
  }, [reloadCurricula])

  useEffect(() => {
    reloadAssessments()
  }, [reloadAssessments])

  const { reviewing, review, close } = useCompletionReview(
    enrollments.filter((e) => e.student_id === activeStudent?.id),
  )

  if (!activeStudent) return null

  const ordered = [...enrollments].sort(
    (a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status),
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Curricula</h2>
        <AddCurriculumDialog
          familyId={activeStudent.family_id}
          studentId={activeStudent.id}
          subjects={subjects}
          library={library}
          onAdded={reloadCurricula}
        />
      </div>

      {ordered.length === 0 ? (
        <p className="text-muted-foreground">No curricula yet.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {ordered.map((enrollment) => (
            <EnrollmentCard
              key={enrollment.id}
              enrollment={enrollment}
              subjects={subjects}
              onChanged={reloadCurricula}
              onAssignmentAdded={reloadWork}
              onReview={() => review(enrollment)}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Assignments</h2>
        <AssignmentDialog
          studentId={activeStudent.id}
          subjects={subjects}
          enrollments={enrollments}
          onSaved={reloadWork}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="sr-only">Assignments</CardTitle>
        </CardHeader>
        <CardContent>
          {assessments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No assignments yet.</p>
          ) : (
            <AssignmentList
              assignments={assessments}
              subjects={subjects}
              enrollments={enrollments}
              onChanged={reloadWork}
            />
          )}
        </CardContent>
      </Card>

      <CurriculumLibrary library={library} subjects={subjects} onChanged={reloadCurricula} />

      {reviewing && reviewing.student_id === activeStudent.id && (
        <CompletionReviewDialog
          key={reviewing.id}
          enrollment={reviewing}
          familyId={activeStudent.family_id}
          onChanged={reloadWork}
          onClose={() => close(reloadCurricula)}
        />
      )}
    </div>
  )
}
