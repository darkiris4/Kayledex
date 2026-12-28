import { type ButtonHTMLAttributes } from "react"
import type { SchoolDaySummary } from "@/lib/api"
import { Check, FileCheck } from "lucide-react"
import { formatDay, toDateString } from "@/lib/dates"
import { useDropTarget } from "@/lib/drag"
import { formatMinutes } from "@/lib/format"
import { STATUS_LABELS } from "@/lib/schoolDayStatus"
import { cn } from "@/lib/utils"

interface DayCellProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  date: string
  schoolDay: SchoolDaySummary | undefined
  // The colour of the day's status, if it has one.
  statusColor: string | null
  // Part of the run of days being marked.
  selected: boolean
  // The day the panel beside the calendar shows.
  shown: boolean
}

export function DayCell({
  date,
  schoolDay,
  statusColor: color,
  selected,
  shown,
  ...buttonProps
}: DayCellProps) {
  // An activity can be dropped on a day.
  const { ref, isOver } = useDropTarget(`day:${date}`, formatDay(date))
  const today = date === toDateString(new Date())
  return (
    <button
      {...buttonProps}
      ref={ref}
      type="button"
      data-date={date}
      aria-pressed={selected || undefined}
      aria-current={shown || undefined}
      style={
        color
          ? { backgroundColor: `color-mix(in srgb, ${color} 14%, var(--card))` }
          : undefined
      }
      className={cn(
        "relative flex min-h-13 min-w-0 select-none flex-col items-center justify-center gap-0.5 rounded-xl [-webkit-touch-callout:none] hover:shadow-[inset_0_0_0_1px_var(--border)]",
        shown && "!bg-soft shadow-[inset_0_0_0_2px_var(--primary)] hover:shadow-[inset_0_0_0_2px_var(--primary)]",
        (selected || isOver) && "shadow-[inset_0_0_0_2px_var(--primary)] hover:shadow-[inset_0_0_0_2px_var(--primary)]",
      )}
    >
      {schoolDay?.has_assessment && (
        <FileCheck aria-label="Assignment done" className="absolute top-0.5 right-0.5 size-3 text-muted-foreground" />
      )}
      {schoolDay?.has_lesson_completed && (
        <Check aria-label="Lesson completed" className="absolute top-0.5 left-0.5 size-3 text-good" />
      )}
      <span
        className={cn(
          "text-[15px] font-semibold tabular-nums",
          today && "flex size-6.5 items-center justify-center rounded-full bg-primary text-primary-foreground",
        )}
      >
        {Number(date.slice(8))}
      </span>
      <span className="text-[10.5px] leading-none text-muted-foreground tabular-nums">
        {schoolDay && schoolDay.total_minutes > 0 ? formatMinutes(schoolDay.total_minutes) : "\u00a0"}
      </span>
      {schoolDay && <span className="sr-only">{STATUS_LABELS[schoolDay.status]}</span>}
    </button>
  )
}
