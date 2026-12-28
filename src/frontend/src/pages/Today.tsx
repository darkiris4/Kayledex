import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type DashboardSummary, type Enrollment } from "@/lib/api"
import { useCompletionReview } from "@/lib/useCompletionReview"
import { CompletionReviewDialog } from "@/components/CompletionReviewDialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Plus } from "lucide-react"
import { Group, PageHeader, ROW, RowText, Screen, Section, Stat, SubjectTile } from "@/components/ui/page"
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
      <Card className="items-center text-center">
        <img src="/logo.png" alt="" className="h-16 w-16" />
        <CardTitle>No students yet</CardTitle>
        <CardContent className="text-muted-foreground">Add a family and a student to get started.</CardContent>
      </Card>
    )
  }

  if (!summary || (loading && summary.student.id !== activeStudent?.id)) {
    return <p className="text-muted-foreground">Loading…</p>
  }

  const everyone = (
    <EveryoneCard
      students={students}
      activeId={summary.student.id}
      reloadKey={summary}
      onSelect={setActiveStudentId}
    />
  )

  if (!summary.active_school_year) {
    return (
      <Screen>
        <PageHeader title="Today" sub={formatDay(summary.today.date)} />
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
        {everyone}
      </Screen>
    )
  }

  const status = summary.today.status
  const dayOff = status === "sick" || status === "holiday" || status === "vacation"
  const records = summary.today.records.filter((r) => !deleted(`activity:${r.id}`))

  return (
    <Screen>
      <PageHeader
        title="Today"
        sub={formatDay(summary.today.date)}
        actions={
          <Button onClick={() => setLogDialogOpen(true)}>
            <Plus />
            Log time
          </Button>
        }
      />

      {dayOff && (
        <Card className="gap-1.5">
          <CardContent>
            <p className="text-lg font-bold">{STATUS_LABELS[status]}: no school today</p>
            <p className="text-muted-foreground">
              The routine is hidden on days marked sick, holiday or vacation. Change the day in the
              Calendar.
            </p>
          </CardContent>
        </Card>
      )}

      <RoutineCard
        key={summary.student.id}
        studentId={summary.student.id}
        date={summary.today.date}
        totalMinutes={summary.today.total_minutes}
        enrollments={enrollments.filter((e) => e.student_id === summary.student.id)}
        reloadKey={summary}
        onLogged={reloadAll}
        actions={<CatchUpDialog onLogged={reloadAll} />}
      />

      <Section
        title="Logged today"
        label="Logged today"
        foot={
          <>
            <SettledNumber value={summary.today.total_minutes} format={formatMinutes} /> logged today
          </>
        }
      >
        <Group>
          {records.length === 0 ? (
            <li className={`${ROW} text-muted-foreground`}>Nothing logged yet today.</li>
          ) : (
            records.map((record) => (
              <li key={record.id} className={ROW}>
                <SubjectTile name={record.subject_name} />
                <RowText
                  title={record.subject_name}
                  detail={[record.activity_description, !record.completed && "Not completed"]
                    .filter(Boolean)
                    .join(" · ")}
                />
                {record.duration_minutes != null && (
                  <span className="shrink-0 text-[15px] text-muted-foreground tabular-nums">
                    {formatMinutes(record.duration_minutes)}
                  </span>
                )}
              </li>
            ))
          )}
        </Group>
      </Section>

      <RecentDaysCard
        key={`recent-${summary.student.id}`}
        studentId={summary.student.id}
        reloadKey={summary}
        today={{
          date: summary.today.date,
          status: summary.today.status ?? "instructional",
          activity_count: records.length,
          total_minutes: summary.today.total_minutes,
          subjects: [...new Set(records.map((r) => r.subject_name))],
        }}
      />
      <WorthALookCard
        key={`look-${summary.student.id}`}
        studentId={summary.student.id}
        familyId={summary.student.family_id}
        enrollments={enrollments}
        reloadKey={summary}
        onReview={review}
      />
      {everyone}
      <Section title="So far">
        <Card>
          <CardContent className="grid grid-cols-2 gap-3">
            <Stat label="This week">
              <p className="text-[22px] font-bold tracking-[-0.02em]">{days(summary.this_week.school_days)}</p>
              <p className="text-[13px] text-muted-foreground">
                <SettledNumber value={summary.this_week.total_minutes} format={formatMinutes} /> logged
              </p>
            </Stat>
            <Stat label="This year">
              <p className="text-[22px] font-bold tracking-[-0.02em]">
                {days(summary.this_year.instructional_days)}
              </p>
              <p className="text-[13px] break-words text-muted-foreground">
                {summary.active_school_year.name} school year
              </p>
            </Stat>
          </CardContent>
        </Card>
      </Section>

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
    </Screen>
  )
}
