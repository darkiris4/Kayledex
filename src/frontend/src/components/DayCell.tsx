import { type ButtonHTMLAttributes } from "react"
import type { SchoolDaySummary } from "@/lib/api"
import { formatDay } from "@/lib/dates"
import { useDropTarget } from "@/lib/drag"
import { formatMinutes } from "@/lib/format"
import { hexToRgba } from "@/lib/schoolDayStatus"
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
  return (
    <button
      {...buttonProps}
      ref={ref}
      type="button"
      data-date={date}
      aria-pressed={selected || undefined}
      aria-current={shown || undefined}
      style={color ? { backgroundColor: hexToRgba(color, 0.15) } : undefined}
      className={cn(
        "relative flex h-14 select-none flex-col items-center justify-center gap-1 rounded-md border border-transparent text-sm [-webkit-touch-callout:none] hover:border-border",
        !color && "hover:bg-muted",
        shown && "border-foreground hover:border-foreground",
        (selected || isOver) && "border-primary ring-2 ring-primary hover:border-primary",
      )}
    >
      {schoolDay?.has_assessment && (
        <span title="Assignment done" className="absolute right-1 top-1 text-xs leading-none">
          📝
        </span>
      )}
      {schoolDay?.has_lesson_completed && (
        <span title="Lesson completed" className="absolute left-1 top-1 text-xs leading-none">
          ✅
        </span>
      )}
      <span>{Number(date.slice(8))}</span>
      {schoolDay &&
        (schoolDay.total_minutes > 0 ? (
          <span
            style={{ backgroundColor: color ?? undefined }}
            className="rounded px-1 text-[10px] font-medium text-white"
          >
            {formatMinutes(schoolDay.total_minutes)}
          </span>
        ) : (
          <span
            style={{ backgroundColor: color ?? undefined }}
            className="h-2.5 w-2.5 rounded-full"
          />
        ))}
    </button>
  )
}
