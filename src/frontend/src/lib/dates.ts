// Local-time date helpers. Deliberately avoid Date.toISOString()/UTC parsing here —
// that shifts the calendar day near midnight depending on the browser's timezone,
// the same class of bug fixed on the backend for "today" (see docker-compose TZ).

export function toDateString(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

// "2026-09-07" as a local date.
export function fromDateString(value: string): Date {
  const [year, month, day] = value.split("-").map(Number)
  return new Date(year, month - 1, day)
}

// e.g. "Monday, September 7"
export function formatDay(value: string, weekday: "long" | "short" = "long"): string {
  return fromDateString(value).toLocaleDateString(undefined, {
    weekday,
    month: weekday === "long" ? "long" : "short",
    day: "numeric",
  })
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

export function endOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0)
}

export function addMonths(d: Date, count: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + count, 1)
}

// e.g. ("2026-08-01", "2027-05-31") -> "2026-2027". Splitting the string directly
// rather than parsing with `new Date()` avoids the same UTC-midnight shift.
export function deriveSchoolYearName(startDate: string, endDate: string): string {
  const startYear = startDate.split("-")[0]
  const endYear = endDate.split("-")[0]
  return startYear === endYear ? startYear : `${startYear}-${endYear}`
}

// e.g. "Sep 7"
export function formatDate(value: string): string {
  return fromDateString(value).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}
