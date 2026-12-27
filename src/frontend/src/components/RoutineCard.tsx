import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Check, Circle, Minus } from "lucide-react"
import { api, type RoutineDay, type RoutineDayItem } from "@/lib/api"
import { formatMinutes, formatTime } from "@/lib/format"
import { nowAndNext } from "@/lib/routine"
import { ActionMenu } from "@/components/ActionMenu"
import { ProgressRing } from "@/components/ProgressRing"
import { LogActivityDialog } from "@/components/LogActivityDialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

interface RoutineCardProps {
  studentId: string
  date: string
  // Read again whenever this changes, as after an activity is logged elsewhere.
  reloadKey: unknown
  onLogged: () => void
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
export function RoutineCard({ studentId, date, reloadKey, onLogged }: RoutineCardProps) {
  const [day, setDay] = useState<RoutineDay | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adjusting, setAdjusting] = useState<RoutineDayItem | null>(null)
  const time = useClock()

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

  if (!day || day.date !== date || !day.has_routine || day.day_off) return null

  const { now, next } = nowAndNext(day.items, time)
  const logged = day.items.filter((e) => e.record_id !== null).length
  const expected = day.items.filter((e) => !e.skipped).length

  return (
    <Card role="region" aria-label="Routine">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          {expected > 0 && (
            <ProgressRing
              done={logged}
              total={expected}
              label={`${logged} of ${expected} routine items logged`}
            />
          )}
          <CardTitle>Routine</CardTitle>
        </div>
        <Link
          to="/settings/routine"
          className="flex min-h-11 items-center text-sm text-muted-foreground underline"
        >
          Edit routine
        </Link>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {day.items.length === 0 && (
          <p className="text-muted-foreground">Nothing in the routine today.</p>
        )}
        <ul className="flex flex-col divide-y">
          {day.items.map((entry) => {
            const { item, record_id, skipped } = entry
            const done = record_id !== null
            const Mark = done ? Check : skipped ? Minus : Circle
            const details = [
              item.start_time && formatTime(item.start_time),
              entry.enrollment_name,
              item.activity_description,
              item.duration_minutes && formatMinutes(item.duration_minutes),
            ].filter(Boolean)
            return (
              <li key={item.id} className="flex items-center gap-2 py-1">
                <button
                  type="button"
                  disabled={done || skipped || busy}
                  onClick={() => log(entry)}
                  className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-md px-1 text-left enabled:hover:bg-muted"
                >
                  <Mark
                    aria-hidden
                    className={`size-5 shrink-0 ${done ? "text-primary" : "text-muted-foreground"}`}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className={`font-medium ${skipped ? "text-muted-foreground" : ""}`}>
                      {entry.subject_name}
                    </span>
                    <span className="text-xs break-words text-muted-foreground">
                      {[done && "Logged", skipped && "Skipped today", ...details]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </button>
                {item.id === now && <Badge>Now</Badge>}
                {item.id === next && <Badge variant="outline">Next</Badge>}
                {!done && (
                  <ActionMenu
                    label={`Actions for ${entry.subject_name}`}
                    actions={
                      skipped
                        ? [
                            {
                              label: "Undo skip",
                              onSelect: () =>
                                run(() => api.routine.unskip(item.id, date)),
                            },
                          ]
                        : [
                            { label: "Edit before logging", onSelect: () => setAdjusting(entry) },
                            {
                              label: "Skip today",
                              onSelect: () => run(() => api.routine.skip(item.id, date)),
                            },
                          ]
                    }
                  />
                )}
              </li>
            )
          })}
        </ul>
        {day.repeat_from && (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={busy}
            onClick={() => run(() => api.routine.repeat(studentId, date), onLogged)}
          >
            {day.repeat_from === dayBefore(date) ? "Repeat yesterday" : "Repeat last school day"}
          </Button>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>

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
    </Card>
  )
}
