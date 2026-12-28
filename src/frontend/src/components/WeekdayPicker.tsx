import { WEEKDAYS } from "@/lib/weekdays"

// The days of the week as round toggles, each marked by its initial.
export function WeekdayPicker({
  value,
  onToggle,
}: {
  value: number[]
  onToggle: (day: number) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {WEEKDAYS.map((day) => (
        <button
          key={day.value}
          type="button"
          role="checkbox"
          aria-checked={value.includes(day.value)}
          aria-label={day.label}
          onClick={() => onToggle(day.value)}
          className="flex size-11 items-center justify-center rounded-full border-2 border-transparent bg-muted text-sm font-semibold aria-checked:border-primary aria-checked:bg-soft aria-checked:text-primary"
        >
          {day.label.charAt(0)}
        </button>
      ))}
    </div>
  )
}
