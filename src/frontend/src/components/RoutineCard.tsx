import { useCallback, useEffect, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { Check, Minus, Plus, SlidersHorizontal } from "lucide-react"
import { api, type Enrollment, type RoutineDay, type RoutineDayItem, type Subject } from "@/lib/api"
import { useStudents } from "@/context/StudentContext"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { Group, Pill, ROW, Section, SubjectTile } from "@/components/ui/page"
import { formatMinutes, formatTime } from "@/lib/format"
import { nowAndNext } from "@/lib/routine"
import { ActionMenu } from "@/components/ActionMenu"
import { ProgressRing } from "@/components/ProgressRing"
import { LogActivityDialog } from "@/components/LogActivityDialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

interface RoutineCardProps {
  studentId: string
  date: string
  // Read again whenever this changes, as after an activity is logged elsewhere.
  reloadKey: unknown
  onLogged: () => void
  totalMinutes: number
  enrollments: Enrollment[]
  // Further buttons under the list.
  actions?: ReactNode
}

function dayBefore(date: string): string {
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - 1)
  return day.toISOString().slice(0, 10)
}

// The current time as "HH:MM", kept up to date.
function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  return now.toTimeString().slice(0, 5)
}

// Nothing is shown for a student without a routine, or on a sick day, holiday or
// vacation.
export function RoutineCard({
  studentId,
  date,
  reloadKey,
  onLogged,
  totalMinutes,
  enrollments,
  actions,
}: RoutineCardProps) {
  const [day, setDay] = useState<RoutineDay | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<RoutineDayItem | null>(null)
  const time = useClock()
  const { activeStudent } = useStudents()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const familyId = activeStudent?.family_id

  useEffect(() => {
    if (familyId) api.subjects.list(familyId).then(setSubjects)
  }, [familyId])

  const load = useCallback(
    () => api.routine.day(studentId, date).then(setDay),
    [studentId, date],
  )

  useEffect(() => {
    load()
  }, [load, reloadKey])

  // Taps stay off until the day has been read again, so an item cannot be logged twice.
  async function run(action: () => Promise<unknown>, after?: () => void) {
    setBusy(true)
    setError(null)
    try {
      await action()
      after?.()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setBusy(false)
    }
  }

  function log({ item, enrollment_id }: RoutineDayItem) {
    run(
      () =>
        api.quickLog.create({
          student_id: studentId,
          subject_id: item.subject_id,
          enrollment_id: enrollment_id ?? undefined,
          date,
          activity_description: item.activity_description ?? undefined,
          duration_minutes: item.duration_minutes ?? undefined,
          start_time: item.start_time ?? undefined,
        }),
      onLogged,
    )
  }

  if (!day || day.date !== date) return null

  const { now, next } = nowAndNext(day.items, time)
  const logged = day.items.filter((e) => e.record_id !== null).length
  const expected = day.items.filter((e) => !e.skipped).length
  const shown = day.has_routine && !day.day_off
  const left = expected - day.items.filter((e) => e.record_id !== null && !e.skipped).length

  const buttons = (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline">
        <Link to="/settings/routine">
          <SlidersHorizontal />
          Edit routine
        </Link>
      </Button>
      <AssignmentDialog
        studentId={studentId}
        subjects={subjects}
        enrollments={enrollments}
        onSaved={onLogged}
        trigger={
          <Button variant="outline">
            <Plus />
            Add a test or assignment
          </Button>
        }
      />
      {actions}
      {shown && day.repeat_from && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => run(() => api.routine.repeat(studentId, date), onLogged)}
        >
          {day.repeat_from === dayBefore(date) ? "Repeat yesterday" : "Repeat last school day"}
        </Button>
      )}
    </div>
  )

  if (!shown) return buttons

  return (
    <section aria-label="Routine" role="region" className="flex flex-col gap-6">
      <Card className="flex-row flex-wrap items-center gap-5 px-4.5">
        {expected > 0 && (
          <ProgressRing
            done={logged}
            total={expected}
            label={`${logged} of ${expected} routine items logged`}
          />
        )}
        <div className="flex min-w-50 flex-1 flex-col gap-2.5">
          <p className="text-xl font-bold tracking-[-0.01em]">
            {expected === 0
              ? "Nothing scheduled today"
              : left === 0
                ? "All done for today"
                : `${left} left on today's list`}
          </p>
          <p className="text-muted-foreground tabular-nums">
            {formatMinutes(totalMinutes)} logged. Tap a subject to log it with the usual time.
          </p>
        </div>
      </Card>

      <Section
        title="Today's routine"
        foot="A suggestion, never a record: only what is logged counts. Times are optional, and a skipped item is just skipped."
      >
        <Group>
          {day.items.length === 0 && (
            <li className={`${ROW} text-muted-foreground`}>Nothing in the routine today.</li>
          )}
          {day.items.map((entry) => {
            const { item, record_id, skipped } = entry
            const done = record_id !== null
            const curriculum = enrollments.find((e) => e.id === entry.enrollment_id)
            const lesson = !done && curriculum?.next_lesson
            const details = [
              entry.enrollment_name,
              lesson && `Lesson ${lesson}`,
              item.activity_description,
            ].filter(Boolean)
            const meta = [
              item.start_time && formatTime(item.start_time),
              item.duration_minutes && formatMinutes(item.duration_minutes),
            ].filter(Boolean)
            const subject = subjects.find((s) => s.id === item.subject_id)
            return (
              <li key={item.id} className={`flex items-center gap-1 py-1 pl-4 ${done ? "pr-4" : "pr-2"}`}>
                <button
                  type="button"
                  disabled={done || skipped || busy}
                  onClick={() => log(entry)}
                  className="grid min-h-13 min-w-0 flex-1 grid-cols-[28px_34px_minmax(0,1fr)] items-center gap-x-3 rounded-lg text-left sm:grid-cols-[28px_34px_minmax(0,1fr)_auto]"
                >
                  <span
                    aria-hidden
                    className={`row-span-2 flex size-7 items-center justify-center rounded-full border-2 sm:row-span-1 ${
                      done ? "border-good bg-good text-white" : "border-muted-foreground"
                    }`}
                  >
                    {done && <Check className="size-4" strokeWidth={3} />}
                    {skipped && <Minus className="size-4" />}
                  </span>
                  <span className="row-span-2 sm:row-span-1">
                    <SubjectTile name={entry.subject_name} color={subject?.color} />
                  </span>
                  <span className="min-w-0 break-words">
                    <span
                      className={`block font-semibold ${done ? "text-muted-foreground" : ""} ${
                        skipped ? "text-muted-foreground line-through" : ""
                      }`}
                    >
                      {entry.subject_name}
                    </span>
                    <span className="block text-[13px] text-muted-foreground">
                      {[done && "Logged", skipped && "Skipped today", ...details]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="col-start-3 flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground tabular-nums sm:col-start-4 sm:justify-end sm:text-[15px]">
                    {item.id === now && <Pill tone="accent">Now</Pill>}
                    {item.id === next && <Pill>Next</Pill>}
                    {meta.join(" · ")}
                  </span>
                </button>
                {!done && (
                  <>
                    <Button
                      variant="secondary"
                      size="xs"
                      className="ml-1 min-h-11 min-w-12"
                      disabled={busy}
                      aria-label={
                        skipped ? `Undo skip of ${entry.subject_name}` : `Skip ${entry.subject_name} today`
                      }
                      onClick={() =>
                        run(() => (skipped ? api.routine.unskip : api.routine.skip)(item.id, date))
                      }
                    >
                      {skipped ? "Undo" : "Skip"}
                    </Button>
                    {!skipped && (
                      <ActionMenu
                        label={`Actions for ${entry.subject_name}`}
                        actions={[{ label: "Edit before logging", onSelect: () => setAdjusting(entry) }]}
                      />
                    )}
                  </>
                )}
              </li>
            )
          })}
        </Group>
        {error && <p className="px-4 text-sm text-destructive">{error}</p>}
      </Section>
      {buttons}

      {adjusting && (
        <LogActivityDialog
          date={date}
          open
          onOpenChange={(open) => !open && setAdjusting(null)}
          onLogged={onLogged}
          preset={{
            subjectId: adjusting.item.subject_id,
            enrollmentId: adjusting.enrollment_id ?? "",
            activityDescription: adjusting.item.activity_description ?? "",
            durationMinutes: adjusting.item.duration_minutes,
            startTime: adjusting.item.start_time,
          }}
        />
      )}
    </section>
  )
}
