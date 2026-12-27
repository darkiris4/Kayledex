import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { ChevronRight } from "lucide-react"
import { api, type HistoryDay } from "@/lib/api"
import { formatDay } from "@/lib/dates"
import { formatMinutes } from "@/lib/format"
import { STATUS_LABELS } from "@/lib/schoolDayStatus"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

// The last few days with logged activity, each opening its day on the calendar.
export function RecentDaysCard({ studentId, reloadKey }: { studentId: string; reloadKey: unknown }) {
  const [days, setDays] = useState<HistoryDay[]>([])

  useEffect(() => {
    api.dashboard.history(studentId).then(setDays)
  }, [studentId, reloadKey])

  if (days.length === 0) return null

  return (
    <Card role="region" aria-label="Recent days">
      <CardHeader>
        <CardTitle>Recent days</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {days.map((day) => (
            <li key={day.date}>
              <Link
                to={`/calendar?date=${day.date}`}
                className="flex min-h-12 items-center gap-2 rounded-md px-1 py-1 hover:bg-muted"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-medium">
                    {formatDay(day.date, "short")}
                    {day.status !== "instructional" && ` · ${STATUS_LABELS[day.status]}`}
                  </span>
                  <span className="text-xs break-words text-muted-foreground">
                    {day.subjects.join(", ")}
                  </span>
                </span>
                {day.total_minutes > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {formatMinutes(day.total_minutes)}
                  </span>
                )}
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
