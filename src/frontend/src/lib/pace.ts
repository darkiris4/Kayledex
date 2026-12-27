import type { Enrollment } from "@/lib/api"

const NUMBERS = ["a", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven"]

function count(n: number, unit: string): string {
  const word = NUMBERS[n - 1] ?? String(n)
  return n === 1 ? `${word} ${unit}` : `${word} ${unit}s`
}

const day = (date: string) => new Date(`${date}T00:00:00`)

// "At this pace, about March", with the year where it is not this one.
export function projectionText(enrollment: Enrollment): string | null {
  if (!enrollment.projected_date) return null
  const finish = day(enrollment.projected_date)
  const month = finish.toLocaleDateString("en-US", { month: "long" })
  const year = finish.getFullYear() === new Date().getFullYear() ? "" : ` ${finish.getFullYear()}`
  return `At this pace, about ${month}${year}`
}

// How the projection stands against the target date, as plain information.
export function againstTarget(projected: string, target: string): string {
  const days = Math.round((day(target).getTime() - day(projected).getTime()) / 86_400_000)
  const size = Math.abs(days)
  if (size < 7) return "about on target"
  const length =
    size < 28 ? count(Math.round(size / 7), "week") : count(Math.round(size / 30), "month")
  return `about ${length} ${days > 0 ? "ahead" : "behind"}`
}

// A target belongs to work still under way.
export function targetText(enrollment: Enrollment): string | null {
  const { target_date, projected_date, status, pace_shown } = enrollment
  if (!pace_shown || !target_date || status === "completed" || status === "set_aside") return null
  const standing = projected_date ? ` · ${againstTarget(projected_date, target_date)}` : ""
  return `Aim: finish by ${target_date}${standing}`
}
