import { useState } from "react"
import { api, type ReportingPeriod } from "@/lib/api"
import { ACTION_ACCENT, ACTION_PLAIN, Group, ROW, Section } from "@/components/ui/page"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

// The progress report of one reporting period, shown only where the student has one.
export function PeriodReportCard({
  studentId,
  periods,
  onArchived,
}: {
  studentId: string
  periods: ReportingPeriod[]
  onArchived: () => void
}) {
  const [chosen, setChosen] = useState("")
  const [archiving, setArchiving] = useState(false)
  if (periods.length === 0) return null
  const period = periods.find((p) => p.id === chosen) ?? periods[0]
  const url = (format: "pdf" | "csv") =>
    `/api/reports/progress?student_id=${studentId}&reporting_period_id=${period.id}&format=${format}`

  async function archive() {
    setArchiving(true)
    try {
      await api.archivedReports.create({
        student_id: studentId,
        kind: "progress",
        reporting_period_id: period.id,
      })
      onArchived()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to archive")
    } finally {
      setArchiving(false)
    }
  }

  return (
    <Section
      title="Progress report for a period"
      label="Progress report for a period"
      foot={`Covers ${period.start_date} to ${period.end_date}.`}
    >
      <Group>
        <li className={`${ROW} justify-between`}>
          <span className="font-semibold">Period</span>
          <Select value={period.id} onValueChange={setChosen}>
            <SelectTrigger aria-label="Reporting period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {periods.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </li>
        <li className={`${ROW} justify-end gap-1.5`}>
          <a className={ACTION_ACCENT} aria-label="Download PDF" href={url("pdf")}>
            PDF
          </a>
          <a className={ACTION_PLAIN} aria-label="Download CSV" href={url("csv")}>
            CSV
          </a>
          <button
            type="button"
            className={ACTION_PLAIN}
            aria-label="Archive PDF"
            disabled={archiving}
            onClick={archive}
          >
            Archive
          </button>
        </li>
      </Group>
    </Section>
  )
}
