import { useEffect, useState } from "react"
import { api, type DashboardSummary, type Student } from "@/lib/api"
import { formatMinutes } from "@/lib/format"
import { STATUS_LABELS } from "@/lib/schoolDayStatus"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

function todayText({ today }: DashboardSummary): string {
  const logged = today.records.length
  if (logged > 0) {
    const time = today.total_minutes > 0 ? ` · ${formatMinutes(today.total_minutes)}` : ""
    return `${logged} logged today${time}`
  }
  if (today.status && today.status !== "instructional") return STATUS_LABELS[today.status]
  return "Nothing logged today"
}

function weekText({ active_school_year, this_week }: DashboardSummary): string {
  if (!active_school_year) return "No school year covers today"
  const count = this_week.school_days
  return `${count} school ${count === 1 ? "day" : "days"} this week`
}

interface EveryoneCardProps {
  students: Student[]
  activeId: string
  // Read again whenever this changes.
  reloadKey: unknown
  onSelect: (studentId: string) => void
}

// The day of every student at a glance, where there is more than one. Choosing a row
// switches to that student.
export function EveryoneCard({ students, activeId, reloadKey, onSelect }: EveryoneCardProps) {
  const [summaries, setSummaries] = useState<DashboardSummary[]>([])
  const shown = students.filter((s) => s.active || s.id === activeId)
  const ids = shown.map((s) => s.id).join()

  useEffect(() => {
    if (shown.length < 2) return
    Promise.all(shown.map((s) => api.dashboard.get(s.id))).then(setSummaries)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, reloadKey])

  if (shown.length < 2) return null

  return (
    <Card role="region" aria-label="All students">
      <CardHeader>
        <CardTitle>All students</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {shown.map((student) => {
            const summary = summaries.find((s) => s.student.id === student.id)
            const current = student.id === activeId
            return (
              <li key={student.id}>
                <button
                  type="button"
                  aria-current={current || undefined}
                  onClick={() => onSelect(student.id)}
                  className={`flex min-h-12 w-full flex-col justify-center rounded-md px-2 py-1 text-left hover:bg-muted ${
                    current ? "bg-muted" : ""
                  }`}
                >
                  <span className="text-sm font-medium break-words">{student.name}</span>
                  {summary && (
                    <span className="text-xs text-muted-foreground">
                      {todayText(summary)} · {weekText(summary)}
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
