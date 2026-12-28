import { Minus, Plus } from "lucide-react"

interface DurationInputProps {
  valueMinutes: string
  onChange: (minutes: string) => void
  idPrefix?: string
}

const STEP = 5

const FIELD =
  "h-11 w-14 rounded-[11px] bg-muted text-center text-xl font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
const STEPPER =
  "flex size-11 shrink-0 items-center justify-center rounded-[11px] bg-muted disabled:opacity-40"

// Reports total minutes as a string, the form the dialogs keep a duration in, and shows
// it as hours and minutes with a step either way.
export function DurationInput({ valueMinutes, onChange, idPrefix = "duration" }: DurationInputProps) {
  const total = valueMinutes === "" ? null : Number(valueMinutes)
  const hoursValue = total === null ? "" : String(Math.floor(total / 60))
  const minutesValue = total === null ? "" : String(total % 60)

  function change(hours: string, minutes: string) {
    if (hours === "" && minutes === "") {
      onChange("")
      return
    }
    onChange(String(Number(hours) * 60 + Number(minutes)))
  }

  const step = (by: number) => onChange(String(Math.max(0, (total ?? 0) + by)))

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={STEPPER}
        aria-label="Less time"
        disabled={!total}
        onClick={() => step(-STEP)}
      >
        <Minus className="size-4" />
      </button>
      <input
        id={`${idPrefix}-hours`}
        type="number"
        inputMode="numeric"
        min="0"
        aria-label="Hours"
        placeholder="0"
        className={FIELD}
        value={hoursValue}
        onChange={(e) => change(e.target.value, minutesValue)}
      />
      <span aria-hidden className="text-muted-foreground">
        h
      </span>
      <input
        id={`${idPrefix}-minutes`}
        type="number"
        inputMode="numeric"
        min="0"
        max="59"
        aria-label="Minutes"
        placeholder="0"
        className={FIELD}
        value={minutesValue}
        onChange={(e) => change(hoursValue, e.target.value)}
      />
      <span aria-hidden className="text-muted-foreground">
        min
      </span>
      <button type="button" className={STEPPER} aria-label="More time" onClick={() => step(STEP)}>
        <Plus className="size-4" />
      </button>
    </div>
  )
}
