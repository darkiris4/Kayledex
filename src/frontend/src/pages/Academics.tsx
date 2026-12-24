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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { AddCurriculumDialog } from "@/components/AddCurriculumDialog"
import { AddAssessmentDialog } from "@/components/AddAssessmentDialog"
import { CurriculumLibrary } from "@/components/CurriculumLibrary"
import { EnrollmentCard } from "@/components/EnrollmentCard"
import { AttachmentManager } from "@/components/AttachmentManager"
import { ActionMenu } from "@/components/ActionMenu"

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

  useEffect(() => {
    reloadCurricula()
  }, [reloadCurricula])

  useEffect(() => {
    reloadAssessments()
  }, [reloadAssessments])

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
              onAssessmentAdded={reloadAssessments}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Assessments</h2>
        <AddAssessmentDialog
          studentId={activeStudent.id}
          subjects={subjects}
          enrollments={enrollments}
          onAdded={reloadAssessments}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="sr-only">Assessments</CardTitle>
        </CardHeader>
        <CardContent>
          {assessments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No assessments logged yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {assessments.map((a) => {
                const subjectName = subjects.find((s) => s.id === a.subject_id)?.name
                const curriculumName = enrollments.find((e) => e.id === a.enrollment_id)?.name
                return (
                  <li key={a.id} className="flex flex-col gap-1 pointer-coarse:gap-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        {a.date} — {subjectName ? `${subjectName}: ` : ""}
                        {a.name}
                        {a.points_earned != null && a.points_possible != null
                          ? ` (${a.points_earned}/${a.points_possible})`
                          : ""}
                        {curriculumName && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            {curriculumName}
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        {a.percentage != null && (
                          <Badge variant="secondary">
                            {a.percentage}%{a.letter_grade ? ` · ${a.letter_grade}` : ""}
                          </Badge>
                        )}
                        <ActionMenu
                          label={`Actions for ${a.name}`}
                          actions={[
                            {
                              label: "Remove",
                              destructive: true,
                              onSelect: async () => {
                                if (!window.confirm("Remove this assessment?")) return
                                await api.assessments.delete(a.id)
                                reloadAssessments()
                              },
                            },
                          ]}
                        />
                      </div>
                    </div>
                    <AttachmentManager associatedType="assessment" associatedId={a.id} />
                  </li>
                )
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <CurriculumLibrary library={library} subjects={subjects} onChanged={reloadCurricula} />
    </div>
  )
}
