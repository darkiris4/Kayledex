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
import { EveryoneCard } from "@/components/EveryoneCard"
import { RoutineCard } from "@/components/RoutineCard"
import { CatchUpDialog } from "@/components/CatchUpDialog"
import { RecentDaysCard } from "@/components/RecentDaysCard"
import { WorthALookCard } from "@/components/WorthALookCard"
import { formatMinutes } from "@/lib/format"
import { formatDay } from "@/lib/dates"
import { STATUS_LABELS } from "@/lib/schoolDayStatus"
import { SettledNumber } from "@/components/SettledNumber"
import { useDeleted, useOnDeleted } from "@/lib/undo"

function days(count: number) {
  return `${count} school ${count === 1 ? "day" : "days"}`
}

export function Today() {
  const {
    students,
    activeStudent,
    setActiveStudentId,
    loading: studentsLoading,
  } = useStudents()
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [logDialogOpen, setLogDialogOpen] = useState(false)

  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const { reviewing, review, close } = useCompletionReview(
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

  const reloadAll = () => {
    loadSummary()
    loadEnrollments()
  }

  const deleted = useDeleted()
  useOnDeleted(reloadAll)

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
        <CardContent className="flex flex-col items-start gap-3 text-muted-foreground">
          {summary.student.name} doesn't have a school year covering today's date yet.
          {/* Past school years can still be filled in. */}
          <CatchUpDialog onLogged={reloadAll} />
        </CardContent>
      </Card>
    )
  }

  const status = summary.today.status
  const dayOff = status === "sick" || status === "holiday" || status === "vacation"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-2xl font-semibold">{formatDay(summary.today.date)}</h2>
          <p className="text-muted-foreground">
            {summary.student.name}
            {summary.student.grade_level ? ` · ${summary.student.grade_level}` : ""}
            {` · ${summary.active_school_year.name} School Year`}
          </p>
          {dayOff && (
            <p className="text-sm text-muted-foreground">
              Marked {STATUS_LABELS[status].toLowerCase()} on the calendar.
            </p>
          )}
        </div>
        <CatchUpDialog onLogged={reloadAll} />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="flex min-w-0 flex-col gap-4">
          <RoutineCard
            key={summary.student.id}
            studentId={summary.student.id}
            date={summary.today.date}
            reloadKey={summary}
            onLogged={reloadAll}
          />

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>Logged today</CardTitle>
              <Button size="sm" onClick={() => setLogDialogOpen(true)}>
                + Add Subject
              </Button>
            </CardHeader>
            <CardContent>
              {summary.today.records.every((r) => deleted(`activity:${r.id}`)) ? (
                <p className="text-muted-foreground">Nothing logged yet today.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {summary.today.records
                    .filter((r) => !deleted(`activity:${r.id}`))
                    .map((record) => (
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
                <SettledNumber value={summary.today.total_minutes} format={formatMinutes} /> logged
                today
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <EveryoneCard
            students={students}
            activeId={summary.student.id}
            reloadKey={summary}
            onSelect={setActiveStudentId}
          />
          <WorthALookCard
            key={`look-${summary.student.id}`}
            studentId={summary.student.id}
            enrollments={enrollments}
            reloadKey={summary}
            onReview={review}
          />
          <RecentDaysCard
            key={`recent-${summary.student.id}`}
            studentId={summary.student.id}
            reloadKey={summary}
          />
          <Card>
            <CardHeader>
              <CardTitle>So far</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm font-medium">This week</p>
                <p>{days(summary.this_week.school_days)}</p>
                <p>
                  <SettledNumber value={summary.this_week.total_minutes} format={formatMinutes} />{" "}
                  logged
                </p>
              </div>
              <div>
                <p className="text-sm font-medium">This year</p>
                <p>{days(summary.this_year.instructional_days)}</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <LogActivityDialog
        date={summary.today.date}
        open={logDialogOpen}
        onOpenChange={setLogDialogOpen}
        onLogged={reloadAll}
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
