import { useState } from "react"
import type { SchoolDayStatus, SchoolDaySummary } from "@/lib/api"
import { formatDay } from "@/lib/dates"
import { getStatusColor, SCHOOL_DAY_STATUSES, STATUS_LABELS } from "@/lib/schoolDayStatus"
import type { DayRange } from "@/lib/useRangeSelect"
import { Button } from "@/components/ui/button"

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
    <div
      role="region"
      aria-label="Mark selected days"
      className="flex flex-col gap-2 rounded-[14px] bg-muted p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          {range.start === range.end
            ? formatDay(range.start, "short")
            : `${formatDay(range.start, "short")} to ${formatDay(range.end, "short")}`}
        </p>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {logged > 0 && (
        <p className="text-[13px] text-muted-foreground">
          {logged === 1 ? "One of these days has" : `${logged} of these days have`} time logged,
          which stays.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {SCHOOL_DAY_STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            disabled={saving}
            onClick={() => mark(status)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-3.5 text-[14.5px] font-semibold disabled:opacity-50"
          >
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ backgroundColor: getStatusColor(status, colors) }}
            />
            {STATUS_LABELS[status]}
          </button>
        ))}
      </div>
    </div>
  )
}
