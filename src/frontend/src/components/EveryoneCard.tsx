import { useEffect, useState } from "react"
import { api, type DashboardSummary, type Student } from "@/lib/api"
import { formatMinutes } from "@/lib/format"
import { STATUS_LABELS } from "@/lib/schoolDayStatus"
import { Check } from "lucide-react"
import { Group, ROW, RowText, Section } from "@/components/ui/page"

function todayText({ today }: DashboardSummary): string {
  const logged = today.records.length
  if (logged > 0) {
    const time = today.total_minutes > 0 ? ` · ${formatMinutes(today.total_minutes)}` : ""
    return `${logged} logged today${time}`
  }
  if (today.status && today.status !== "instructional") return STATUS_LABELS[today.status]
  return "Nothing logged today"
}

function weekText({ active_school_year, this_week }: DashboardSummary): string {
  if (!active_school_year) return "No school year covers today"
  const count = this_week.school_days
  return `${count} school ${count === 1 ? "day" : "days"} this week`
}

interface EveryoneCardProps {
  students: Student[]
  activeId: string
  // Read again whenever this changes.
  reloadKey: unknown
  onSelect: (studentId: string) => void
}

// The day of every student at a glance, where there is more than one. Choosing a row
// switches to that student.
export function EveryoneCard({ students, activeId, reloadKey, onSelect }: EveryoneCardProps) {
  const [summaries, setSummaries] = useState<DashboardSummary[]>([])
  const shown = students.filter((s) => s.active || s.id === activeId)
  const ids = shown.map((s) => s.id).join()

  useEffect(() => {
    if (shown.length < 2) return
    Promise.all(shown.map((s) => api.dashboard.get(s.id))).then(setSummaries)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, reloadKey])

  if (shown.length < 2) return null

  return (
    <Section title="All students" label="All students">
      <Group>
        {shown.map((student) => {
          const summary = summaries.find((s) => s.student.id === student.id)
          const current = student.id === activeId
          return (
            <li key={student.id}>
              <button
                type="button"
                aria-current={current || undefined}
                onClick={() => onSelect(student.id)}
                className={`${ROW} hover:bg-muted`}
              >
                <span
                  aria-hidden
                  className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-soft font-round font-bold text-primary"
                >
                  {student.name.charAt(0).toUpperCase()}
                </span>
                <RowText
                  title={student.name}
                  detail={summary && `${todayText(summary)} · ${weekText(summary)}`}
                />
                {current && <Check aria-hidden className="size-5 shrink-0 text-primary" />}
              </button>
            </li>
          )
        })}
      </Group>
    </Section>
  )
}
