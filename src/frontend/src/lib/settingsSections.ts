import {
  BookOpen,
  CalendarDays,
  CalendarRange,
  Database,
  GraduationCap,
  Image,
  KeyRound,
  ListChecks,
  Palette,
  Paintbrush,
  Percent,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react"

export type SettingsSectionId =
  | "family"
  | "school-year"
  | "grading"
  | "reporting-periods"
  | "report-branding"
  | "appearance"
  | "calendar-colors"
  | "sign-in"
  | "data"
  | "delete-everything"

interface SettingsSectionInfo {
  id: SettingsSectionId
  label: string
  icon: LucideIcon
}

export const SETTINGS_SECTIONS: SettingsSectionInfo[] = [
  { id: "family", label: "Family details", icon: Users },
  { id: "school-year", label: "School year and tracking", icon: CalendarDays },
  { id: "grading", label: "Grading", icon: Percent },
  { id: "reporting-periods", label: "Reporting periods", icon: CalendarRange },
  { id: "report-branding", label: "Report branding", icon: Image },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "calendar-colors", label: "Calendar colors", icon: Paintbrush },
  { id: "sign-in", label: "Sign-in", icon: KeyRound },
  { id: "data", label: "Backup and export", icon: Database },
  { id: "delete-everything", label: "Delete everything", icon: Trash2 },
]

export const STUDENTS_ROW = { to: "/settings/students", label: "Students and subjects", icon: GraduationCap }

const LIBRARY_ROW = { to: "/settings/library", label: "Curriculum library", icon: BookOpen }

const ROUTINE_ROW = { to: "/settings/routine", label: "Daily routine", icon: ListChecks }

function row(id: SettingsSectionId) {
  const section = SETTINGS_SECTIONS.find((s) => s.id === id)!
  return { to: `/settings/${section.id}`, label: section.label, icon: section.icon }
}

// The Settings list, group by group. The destructive action comes last, on its own.
export const SETTINGS_GROUPS = [
  { title: "Family", rows: [STUDENTS_ROW, row("family")] },
  { title: "Schooling", rows: [ROUTINE_ROW, row("school-year"), row("grading"), row("reporting-periods"), row("report-branding")] },
  { title: "Learning", rows: [LIBRARY_ROW] },
  { title: "App", rows: [row("appearance"), row("calendar-colors"), row("sign-in")] },
  { title: "Data", rows: [row("data")] },
  { title: null, rows: [row("delete-everything")] },
]
