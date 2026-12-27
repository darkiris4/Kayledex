import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type DashboardSummary, type Enrollment } from "@/lib/api"
import { useCompletionReview } from "@/lib/useCompletionReview"
import { CompletionReviewDialog } from "@/components/CompletionReviewDialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Button } from "@/components/ui/button"
import { LogActivityDialog } from "@/components/LogActivityDialog"
import { RoutineCard } from "@/components/RoutineCard"
import { formatMinutes } from "@/lib/format"

export function Dashboard() {
  const { students, activeStudent, loading: studentsLoading } = useStudents()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [logDialogOpen, setLogDialogOpen] = useState(false)

  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const { reviewing, close } = useCompletionReview(
    enrollments.filter((e) => e.student_id === activeStudent?.id),
  )

  // Logging an activity can finish a curriculum, so they are read after each one.
  const loadEnrollments = useCallback(() => {
    if (activeStudent) api.enrollments.list(activeStudent.id).then(setEnrollments)
  }, [activeStudent])

  useEffect(() => {
    loadEnrollments()
  }, [loadEnrollments])

  const loadSummary = useCallback(() => {
    if (!activeStudent) {
      setSummary(null)
      return
    }
    setLoading(true)
    return api.dashboard
      .get(activeStudent.id)
      .then(setSummary)
      .finally(() => setLoading(false))
  }, [activeStudent])

  useEffect(() => {
    loadSummary()
  }, [loadSummary])

  if (studentsLoading) return null

  if (students.length === 0) {
    return (
      <Card>
        <CardHeader className="items-center text-center">
          <img src="/logo.png" alt="" className="mb-2 h-16 w-16" />
          <CardTitle>No students yet</CardTitle>
        </CardHeader>
        <CardContent className="text-center text-muted-foreground">
          Add a family and a student to get started.
        </CardContent>
      </Card>
    )
  }

  if (!summary || (loading && summary.student.id !== activeStudent?.id)) {
    return <p className="text-muted-foreground">Loading…</p>
  }

  if (!summary.active_school_year) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No active school year</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground">
          {summary.student.name} doesn't have a school year covering today's date yet.
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-semibold">{summary.active_school_year.name} School Year</h2>
        <p className="text-muted-foreground">
          {summary.student.name}
          {summary.student.grade_level ? ` · ${summary.student.grade_level}` : ""}
        </p>
      </div>

      <RoutineCard
        key={summary.student.id}
        studentId={summary.student.id}
        date={summary.today.date}
        reloadKey={summary}
        onLogged={() => {
          loadSummary()
          loadEnrollments()
        }}
      />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Today</CardTitle>
          <Button size="sm" onClick={() => setLogDialogOpen(true)}>
            + Add Subject
          </Button>
        </CardHeader>
        <CardContent>
          {summary.today.records.length === 0 ? (
            <p className="text-muted-foreground">Nothing logged yet today.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {summary.today.records.map((record) => (
                <li key={record.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {record.completed ? "✓" : "○"} {record.subject_name}
                    {record.activity_description ? ` — ${record.activity_description}` : ""}
                  </span>
                  {record.duration_minutes != null && (
                    <Badge variant="secondary">{formatMinutes(record.duration_minutes)}</Badge>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Separator className="my-4" />
          <p className="text-sm text-muted-foreground">
            {formatMinutes(summary.today.total_minutes)} logged today
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>This Week</CardTitle>
          </CardHeader>
          <CardContent>
            <p>{summary.this_week.school_days} school days</p>
            <p>{formatMinutes(summary.this_week.total_minutes)} logged</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>This Year</CardTitle>
          </CardHeader>
          <CardContent>
            <p>{summary.this_year.instructional_days} school days</p>
          </CardContent>
        </Card>
      </div>

      <LogActivityDialog
        date={summary.today.date}
        open={logDialogOpen}
        onOpenChange={setLogDialogOpen}
        onLogged={() => {
          loadSummary()
          loadEnrollments()
        }}
      />

      {reviewing && activeStudent && reviewing.student_id === activeStudent.id && (
        <CompletionReviewDialog
          key={reviewing.id}
          enrollment={reviewing}
          familyId={activeStudent.family_id}
          onChanged={loadEnrollments}
          onClose={() => close(loadEnrollments)}
        />
      )}
    </div>
  )
}
