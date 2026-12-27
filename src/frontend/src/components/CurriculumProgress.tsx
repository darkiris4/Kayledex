import type { ReactNode } from "react"
import type { Enrollment } from "@/lib/api"
import { SettledNumber } from "@/components/SettledNumber"
import { Progress } from "@/components/ui/progress"

// Lessons done out of those required, or time toward a goal of hours. A curriculum with
// no fixed end has no progress to show.
export function CurriculumProgress({ enrollment }: { enrollment: Enrollment }) {
  let value: number
  let label: ReactNode
  if (enrollment.tracking === "lessons" && enrollment.lessons_total > 0) {
    value = enrollment.completion_percentage
    label = (
      <>
        {enrollment.lessons_completed}/{enrollment.lessons_total} · <SettledNumber value={value} />%
      </>
    )
  } else if (enrollment.tracking === "goal" && enrollment.goal_hours) {
    value = Math.min(100, Math.round((enrollment.minutes_logged / (enrollment.goal_hours * 60)) * 100))
    label = (
      <>
        <SettledNumber value={value} />%
      </>
    )
  } else {
    return null
  }
  return (
    <span className="flex items-center gap-2">
      <Progress value={value} aria-label={`Progress of ${enrollment.name}`} className="h-2" />
      <span className="whitespace-nowrap text-xs text-muted-foreground">{label}</span>
    </span>
  )
}
