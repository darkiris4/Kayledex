import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { useStudents } from "@/context/StudentContext"
import { api, type ArchivedReport, type ReportingPeriod, type SchoolYear } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { ArchivedReportsCard } from "@/components/ArchivedReportsCard"
import { PeriodReportCard } from "@/components/PeriodReportCard"
import { TranscriptCard } from "@/components/TranscriptCard"
import { Card, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const REPORTS = [
  { slug: "attendance", label: "Attendance Report" },
  { slug: "subject-activity", label: "Subject Activity Report" },
  { slug: "report-card", label: "Academic Report Card" },
  { slug: "curriculum-progress", label: "Curriculum Progress Report" },
  { slug: "daily-activity-log", label: "Daily Activity Log" },
] as const

function isCurrent(year: SchoolYear) {
  const today = toDateString(new Date())
  return year.start_date <= today && year.end_date >= today
}

export function Reports() {
  const { activeStudent } = useStudents()
  const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([])
  const [schoolYearId, setSchoolYearId] = useState("")
  const [archived, setArchived] = useState<ArchivedReport[]>([])
  const [archiving, setArchiving] = useState(false)

  const loadArchived = useCallback(() => {
    if (activeStudent) api.archivedReports.list(activeStudent.id).then(setArchived)
  }, [activeStudent])

  useEffect(() => {
    loadArchived()
  }, [loadArchived])

  const [periods, setPeriods] = useState<ReportingPeriod[]>([])
  useEffect(() => {
    if (!activeStudent) return
    api.reportingPeriods
      .list(activeStudent.family_id)
      .then((all) =>
        setPeriods(all.filter((p) => !p.student_id || p.student_id === activeStudent.id)),
      )
  }, [activeStudent])

  useEffect(() => {
    if (!activeStudent) return
    api.schoolYears.list(activeStudent.id).then((years) => {
      setSchoolYears(years)
      const current = years.find(isCurrent)
      setSchoolYearId(current?.id ?? years[0]?.id ?? "")
    })
  }, [activeStudent])

  if (!activeStudent) return null

  if (schoolYears.length === 0) {
    return (
      <p className="text-muted-foreground">
        No school year set up yet.{" "}
        <Link to="/settings/students" className="underline">
          Add one for {activeStudent.name}
        </Link>
        .
      </p>
    )
  }

  const schoolYear = schoolYears.find((y) => y.id === schoolYearId)
  const studentId = activeStudent.id

  async function archiveReportCard(yearId: string) {
    setArchiving(true)
    try {
      await api.archivedReports.create({
        student_id: studentId,
        kind: "report_card",
        school_year_id: yearId,
      })
      loadArchived()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to archive")
    } finally {
      setArchiving(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold">Reports</h2>
          <Select value={schoolYearId} onValueChange={setSchoolYearId}>
            <SelectTrigger aria-label="School year" className="min-w-[160px]">
              <SelectValue placeholder="Select year" />
            </SelectTrigger>
            <SelectContent>
              {schoolYears.map((y) => (
                <SelectItem key={y.id} value={y.id}>
                  {y.name}
                  {isCurrent(y) ? " (current)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {schoolYear && (
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <a href={`/api/reports/all?school_year_id=${schoolYear.id}&format=pdf`}>
                Download All (PDF)
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={`/api/reports/all?school_year_id=${schoolYear.id}&format=csv`}>
                Download All (CSV)
              </a>
            </Button>
          </div>
        )}
      </div>

      {schoolYear && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Covers {schoolYear.start_date} to {schoolYear.end_date}.
          </p>
          {REPORTS.map((report) => (
            <Card key={report.slug}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">{report.label}</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <a href={`/api/reports/${report.slug}?school_year_id=${schoolYear.id}&format=pdf`}>
                      Download PDF
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <a href={`/api/reports/${report.slug}?school_year_id=${schoolYear.id}&format=csv`}>
                      Download CSV
                    </a>
                  </Button>
                  {report.slug === "report-card" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={archiving}
                      onClick={() => archiveReportCard(schoolYear.id)}
                    >
                      Archive PDF
                    </Button>
                  )}
                </div>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      <PeriodReportCard studentId={studentId} periods={periods} onArchived={loadArchived} />

      <TranscriptCard key={studentId} studentId={studentId} onArchived={loadArchived} />

      <ArchivedReportsCard reports={archived} onChanged={loadArchived} />
    </div>
  )
}
