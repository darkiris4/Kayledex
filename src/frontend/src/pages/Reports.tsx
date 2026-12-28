import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { useStudents } from "@/context/StudentContext"
import { api, type ArchivedReport, type ReportingPeriod, type SchoolYear } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { ArchivedReportsCard } from "@/components/ArchivedReportsCard"
import { PeriodReportCard } from "@/components/PeriodReportCard"
import { TranscriptCard } from "@/components/TranscriptCard"
import { Card, CardContent } from "@/components/ui/card"
import { ACTION_ACCENT, ACTION_PLAIN, Group, ROW, RowText, Section } from "@/components/ui/page"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const REPORTS = [
  { slug: "attendance", label: "Attendance", detail: "Days and hours by status" },
  { slug: "subject-activity", label: "Subject activity", detail: "Time per subject and each curriculum's own grade" },
  { slug: "report-card", label: "Report card", detail: "Every curriculum's progress and its own grade, if scored" },
  { slug: "curriculum-progress", label: "Curriculum progress", detail: "Lessons completed per curriculum" },
  { slug: "daily-activity-log", label: "Daily activity log", detail: "Every entry, day by day" },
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
      <Card>
        <CardContent className="text-muted-foreground">
          No school year set up yet.{" "}
          <Link to="/settings/students" className="font-semibold text-primary underline">
            Add one for {activeStudent.name}
          </Link>
          .
        </CardContent>
      </Card>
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

  const url = (slug: string, yearId: string, format: "pdf" | "csv") =>
    `/api/reports/${slug}?school_year_id=${yearId}&format=${format}`

  return (
    <>
      <Section
        title="Reports"
        foot={schoolYear && `Covers ${schoolYear.start_date} to ${schoolYear.end_date}.`}
      >
        <Group>
          <li className={`${ROW} justify-between`}>
            <span className="font-semibold">School year</span>
            <Select value={schoolYearId} onValueChange={setSchoolYearId}>
              <SelectTrigger aria-label="School year">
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
          </li>
          {schoolYear &&
            REPORTS.map((report) => (
              <li key={report.slug} className={`${ROW} flex-wrap justify-end`}>
                <span className="flex min-w-0 flex-1 basis-40">
                  <RowText title={report.label} detail={report.detail} />
                </span>
                <span className="flex gap-1.5">
                  <a className={ACTION_ACCENT} aria-label="Download PDF" href={url(report.slug, schoolYear.id, "pdf")}>
                    PDF
                  </a>
                  <a className={ACTION_PLAIN} aria-label="Download CSV" href={url(report.slug, schoolYear.id, "csv")}>
                    CSV
                  </a>
                  {report.slug === "report-card" && (
                    <button
                      type="button"
                      className={ACTION_PLAIN}
                      aria-label="Archive PDF"
                      disabled={archiving}
                      onClick={() => archiveReportCard(schoolYear.id)}
                    >
                      Archive
                    </button>
                  )}
                </span>
              </li>
            ))}
          {schoolYear && (
            <li className={`${ROW} flex-wrap justify-end`}>
              <span className="flex min-w-0 flex-1 basis-40">
                <RowText title="All five as one ZIP" detail="Branded with the family's logo" />
              </span>
              <span className="flex gap-1.5">
                <a className={ACTION_ACCENT} aria-label="Download All (PDF)" href={url("all", schoolYear.id, "pdf")}>
                  PDF
                </a>
                <a className={ACTION_PLAIN} aria-label="Download All (CSV)" href={url("all", schoolYear.id, "csv")}>
                  CSV
                </a>
              </span>
            </li>
          )}
        </Group>
      </Section>

      <PeriodReportCard studentId={studentId} periods={periods} onArchived={loadArchived} />

      <TranscriptCard key={studentId} studentId={studentId} onArchived={loadArchived} />

      <ArchivedReportsCard reports={archived} onChanged={loadArchived} />
    </>
  )
}
