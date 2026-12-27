import { useState } from "react"
import type { SchoolDayStatus, SchoolDaySummary } from "@/lib/api"
import { formatDay } from "@/lib/dates"
import { getStatusColor, SCHOOL_DAY_STATUSES, STATUS_LABELS } from "@/lib/schoolDayStatus"
import type { DayRange } from "@/lib/useRangeSelect"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

interface MarkDaysBarProps {
  range: DayRange
  // The month's recorded days.
  schoolDays: SchoolDaySummary[]
  colors: Record<string, string> | null | undefined
  onMark: (status: SchoolDayStatus) => Promise<void>
  onCancel: () => void
}

// Offers the day statuses for the selected run of days.
export function MarkDaysBar({ range, schoolDays, colors, onMark, onCancel }: MarkDaysBarProps) {
  const [saving, setSaving] = useState(false)
  const logged = schoolDays.filter(
    (d) => d.date >= range.start && d.date <= range.end && d.total_minutes > 0,
  ).length

  async function mark(status: SchoolDayStatus) {
    setSaving(true)
    try {
      await onMark(status)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card
      role="region"
      aria-label="Mark selected days"
      className="sticky bottom-20 z-30 md:bottom-4"
    >
      <CardContent className="flex flex-col gap-3 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">
            {range.start === range.end
              ? formatDay(range.start, "short")
              : `${formatDay(range.start, "short")} to ${formatDay(range.end, "short")}`}
          </p>
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        </div>
        {logged > 0 && (
          <p className="text-xs text-muted-foreground">
            {logged === 1 ? "One of these days has" : `${logged} of these days have`} time
            logged, which stays.
          </p>
        )}
        <div className="flex flex-wrap gap-2 pointer-coarse:gap-3">
          {SCHOOL_DAY_STATUSES.map((status) => (
            <Button
              key={status}
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => mark(status)}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: getStatusColor(status, colors) }}
              />
              {STATUS_LABELS[status]}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
