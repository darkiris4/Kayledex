import { useState } from "react"
import { api, type ReportingPeriod } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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
    <Card role="region" aria-label="Progress report for a period">
      <CardHeader>
        <CardTitle className="text-base">Progress report for a period</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Select value={period.id} onValueChange={setChosen}>
          <SelectTrigger aria-label="Reporting period" className="min-w-[160px]">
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
        <p className="text-sm text-muted-foreground">
          Covers {period.start_date} to {period.end_date}.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <a href={url("pdf")}>Download PDF</a>
          </Button>
          <Button asChild size="sm" variant="outline">
            <a href={url("csv")}>Download CSV</a>
          </Button>
          <Button size="sm" variant="outline" disabled={archiving} onClick={archive}>
            Archive PDF
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
