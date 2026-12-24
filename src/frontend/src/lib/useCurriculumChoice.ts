import { useEffect, useState } from "react"
import { api, type Enrollment } from "@/lib/api"

// The curriculum chosen for an activity in a subject. With offerDefault, choosing a
// subject selects the curriculum the server suggests; "" stands for none.
export function useCurriculumChoice(
  studentId: string | undefined,
  subjectId: string,
  open: boolean,
  offerDefault: boolean,
) {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [enrollmentId, setEnrollmentId] = useState("")

  useEffect(() => {
    if (!open || !studentId) return
    api.enrollments.list(studentId).then(setEnrollments)
  }, [open, studentId])

  useEffect(() => {
    if (!open || !studentId || !subjectId || !offerDefault) return
    let current = true
    api.quickLog.defaultCurriculum(studentId, subjectId).then((result) => {
      if (current) setEnrollmentId(result.enrollment_id ?? "")
    })
    return () => {
      current = false
    }
  }, [open, studentId, subjectId, offerDefault])

  return {
    choices: enrollments.filter((e) => e.subject_id === subjectId),
    enrollmentId,
    setEnrollmentId,
  }
}
