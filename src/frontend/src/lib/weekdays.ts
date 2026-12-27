// Numbered as the API numbers them: 0 is Monday.
export const WEEKDAYS = [
  { value: 0, label: "Mon" },
  { value: 1, label: "Tue" },
  { value: 2, label: "Wed" },
  { value: 3, label: "Thu" },
  { value: 4, label: "Fri" },
  { value: 5, label: "Sat" },
  { value: 6, label: "Sun" },
]

export const SCHOOL_WEEK = [0, 1, 2, 3, 4]

export function describeDays(days: number[]): string {
  if (days.length === 7) return "Every day"
  if (days.join() === SCHOOL_WEEK.join()) return "Weekdays"
  return WEEKDAYS.filter((d) => days.includes(d.value))
    .map((d) => d.label)
    .join(", ")
}
