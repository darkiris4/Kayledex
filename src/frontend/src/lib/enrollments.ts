import type { Enrollment, EnrollmentStatus, LessonStatus, TrackingMethod } from "@/lib/api"
import { formatMinutes } from "@/lib/format"
import { creditText } from "@/lib/records"

export const ENROLLMENT_STATUS_LABELS: Record<EnrollmentStatus, string> = {
  active: "Active",
  planned: "Planned",
  paused: "Paused",
  completed: "Completed",
  set_aside: "Set aside",
}

export const LESSON_STATUS_LABELS: Record<LessonStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  mastered: "Mastered",
  skipped: "Skipped",
  excused: "Excused",
}

export const TRACKING_LABELS: Record<TrackingMethod, string> = {
  lessons: "By lessons",
  goal: "Toward a goal of hours",
  open: "No fixed end",
}

// The menu entry that opens the completion review, where the enrollment has one.
export function reviewAction(enrollment: Enrollment, onReview: () => void) {
  if (enrollment.status === "planned" || enrollment.status === "set_aside") return []
  const full =
    enrollment.tracking === "lessons"
      ? enrollment.lessons_total > 0 && enrollment.lessons_completed === enrollment.lessons_total
      : enrollment.goal_hours != null && enrollment.minutes_logged >= enrollment.goal_hours * 60
  const early = !full && enrollment.status !== "completed"
  return [{ label: early ? "Finish early…" : "Completion review…", onSelect: onReview }]
}

// Shown beside the time logged where the course has a credit. Advisory only.
export function creditProgress(enrollment: Enrollment): string | null {
  if (enrollment.credit == null || enrollment.credit_hours == null) return null
  const hours = Math.floor(enrollment.minutes_logged / 60)
  return `${hours}h of ${enrollment.credit_hours}h toward ${creditText(enrollment.credit)}`
}

export function timeLogged(enrollment: Enrollment): string {
  return enrollment.tracking === "goal" && enrollment.goal_hours != null
    ? `${formatMinutes(enrollment.minutes_logged)} of ${enrollment.goal_hours} hours`
    : `${formatMinutes(enrollment.minutes_logged)} logged`
}

// Nothing is next once a curriculum has been completed or set aside.
export function nextLessonText(enrollment: Enrollment): string | null {
  if (enrollment.status === "completed" || enrollment.status === "set_aside") return null
  return enrollment.next_lesson != null ? `Next: lesson ${enrollment.next_lesson}` : null
}

export function gradeText(enrollment: Enrollment): string | null {
  if (enrollment.grade_percentage == null) return null
  const letter = enrollment.grade_letter ? ` · ${enrollment.grade_letter}` : ""
  return `Grade ${enrollment.grade_percentage}%${letter}`
}

// How far a curriculum has come: the share to show as a bar, where it has an end, and
// the words beside it.
export function rowProgress(enrollment: Enrollment): { percent: number | null; text: string | null } {
  if (enrollment.tracking === "lessons" && enrollment.lessons_total > 0) {
    const count = `${enrollment.lessons_completed} of ${enrollment.lessons_total} done`
    const next = nextLessonText(enrollment) ? `Lesson ${enrollment.next_lesson} · ` : ""
    return { percent: enrollment.completion_percentage, text: next + count }
  }
  if (enrollment.tracking === "goal" && enrollment.goal_hours) {
    const percent = Math.round((enrollment.minutes_logged / (enrollment.goal_hours * 60)) * 100)
    return {
      percent: Math.min(100, percent),
      text: `${Math.floor(enrollment.minutes_logged / 60)} of ${enrollment.goal_hours} hours`,
    }
  }
  return { percent: null, text: null }
}
