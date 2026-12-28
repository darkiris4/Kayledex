import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { api, type HistoryDay } from "@/lib/api"
import { formatDay, fromDateString } from "@/lib/dates"
import { formatMinutes } from "@/lib/format"
import { STATUS_LABELS } from "@/lib/schoolDayStatus"
import { Card } from "@/components/ui/card"
import { Section } from "@/components/ui/page"

// The last few days with logged activity, each opening its day on the calendar.
export function RecentDaysCard({
  studentId,
  reloadKey,
  today: current,
}: {
  studentId: string
  reloadKey: unknown
  today: HistoryDay
}) {
  const [days, setDays] = useState<HistoryDay[]>([])

  useEffect(() => {
    api.dashboard.history(studentId).then(setDays)
  }, [studentId, reloadKey])

  if (days.length === 0 && current.activity_count === 0) return null

  // Oldest first, so that the latest stands at the right.
  const all = current.activity_count > 0 ? [current, ...days.filter((d) => d.date !== current.date)] : days
  const shown = all.slice(0, 5).reverse()
  const most = Math.max(1, ...shown.map((d) => d.total_minutes))
  const total = shown.reduce((sum, d) => sum + d.total_minutes, 0)

  return (
    <Section title="Recent days" label="Recent days">
      <Card className="gap-2.5 px-4.5">
        <ul className="flex h-24 items-end gap-2.5">
          {shown.map((day) => {
            const isToday = day.date === current.date
            const name = [
              formatDay(day.date, "short"),
              day.status !== "instructional" && STATUS_LABELS[day.status],
              day.total_minutes > 0 && formatMinutes(day.total_minutes),
              day.subjects.join(", "),
            ]
              .filter(Boolean)
              .join(" · ")
            return (
              <li key={day.date} className="h-full flex-1">
                <Link
                  to={`/calendar?date=${day.date}`}
                  aria-label={name}
                  title={name}
                  className={`flex h-full flex-col items-center justify-end gap-1.5 rounded-lg text-xs ${
                    isToday ? "font-bold text-foreground" : "text-muted-foreground"
                  }`}
                >
                  <span
                    className={`w-full max-w-11 rounded-t-lg rounded-b-sm ${isToday ? "bg-primary" : "bg-soft"}`}
                    style={{ height: `${Math.max(6, Math.round((day.total_minutes / most) * 64))}px` }}
                  />
                  {fromDateString(day.date).toLocaleDateString(undefined, { weekday: "narrow" })}
                </Link>
              </li>
            )
          })}
        </ul>
        <p className="text-muted-foreground tabular-nums">{formatMinutes(total)} logged</p>
      </Card>
    </Section>
  )
}
