import type { SchoolDayStatus } from "@/lib/api"

export const SCHOOL_DAY_STATUSES: SchoolDayStatus[] = [
  "instructional",
  "partial",
  "non_instructional",
  "holiday",
  "vacation",
  "sick",
  "field_trip",
  "other",
]

export const STATUS_LABELS: Record<SchoolDayStatus, string> = {
  instructional: "School Day",
  partial: "Partial",
  non_instructional: "Day Off",
  holiday: "Holiday",
  vacation: "Vacation",
  sick: "Sick",
  field_trip: "Field Trip",
  other: "Other",
}

// Hex so these can back <input type="color"> in Settings and be overridden per family
// (Settings.calendar_status_colors) rather than being fixed Tailwind classes.
export const DEFAULT_STATUS_COLORS: Record<SchoolDayStatus, string> = {
  instructional: "#007f9e",
  partial: "#c9a227",
  non_instructional: "#9aa3b2",
  holiday: "#4a78f0",
  vacation: "#2fae78",
  sick: "#d98a1f",
  field_trip: "#8e5ad8",
  other: "#9aa3b2",
}

export function getStatusColor(
  status: SchoolDayStatus,
  overrides: Record<string, string> | null | undefined,
): string {
  const chosen = overrides?.[status]
  if (chosen) return chosen
  // School days follow the accent until the family picks a colour for them.
  return status === "instructional" ? "var(--primary)" : DEFAULT_STATUS_COLORS[status]
}
