import type { EnrollmentStatus, LessonStatus, TrackingMethod } from "@/lib/api"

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
