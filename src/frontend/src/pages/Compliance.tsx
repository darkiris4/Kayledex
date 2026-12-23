import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import {
  api,
  type ComplianceProfileDetail,
  type ComplianceProfileSummary,
  type ComplianceReport,
  type SchoolYear,
  type Subject,
} from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MapSubjectPicker } from "@/components/MapSubjectPicker"

function RequirementMark({ satisfied }: { satisfied: boolean | null }) {
  const label = satisfied === null ? "Not evaluated" : satisfied ? "Satisfied" : "Not satisfied"
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={satisfied ? "text-emerald-600" : "text-muted-foreground"}
    >
      {satisfied === null ? "–" : satisfied ? "✓" : "○"}
    </span>
  )
}

export function Compliance() {
  const { activeStudent } = useStudents()
  const [schoolYear, setSchoolYear] = useState<SchoolYear | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [profiles, setProfiles] = useState<ComplianceProfileSummary[]>([])
  const [selectedProfileId, setSelectedProfileId] = useState("")
  const [report, setReport] = useState<ComplianceReport | null>(null)
  const [profileDetail, setProfileDetail] = useState<ComplianceProfileDetail | null>(null)

  useEffect(() => {
    if (!activeStudent) return
    api.subjects.list(activeStudent.family_id).then(setSubjects)
    api.compliance.listProfiles().then(setProfiles)
    api.schoolYears.list(activeStudent.id).then((years) => {
      const today = toDateString(new Date())
      setSchoolYear(years.find((y) => y.start_date <= today && y.end_date >= today) ?? null)
    })
  }, [activeStudent])

  const reloadReport = useCallback(() => {
    if (!schoolYear) return
    api.compliance.getReport(schoolYear.id).then(setReport)
  }, [schoolYear])

  useEffect(() => {
    reloadReport()
  }, [reloadReport])

  useEffect(() => {
    if (!schoolYear?.compliance_profile_id) {
      setProfileDetail(null)
      return
    }
    api.compliance.getProfile(schoolYear.compliance_profile_id).then(setProfileDetail)
  }, [schoolYear?.compliance_profile_id])

  async function handleSetProfile() {
    if (!schoolYear || !selectedProfileId) return
    const updated = await api.schoolYears.update(schoolYear.id, {
      compliance_profile_id: selectedProfileId,
    })
    setSchoolYear(updated)
  }

  if (!activeStudent) return null

  if (!schoolYear) {
    return <p className="text-muted-foreground">No school year covers today's date yet.</p>
  }

  if (!schoolYear.compliance_profile_id) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Choose Your State's Requirements</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Select value={selectedProfileId} onValueChange={setSelectedProfileId}>
            <SelectTrigger className="w-full sm:w-[240px]">
              <SelectValue placeholder="Select your state" />
            </SelectTrigger>
            <SelectContent>
              {profiles.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button disabled={!selectedProfileId} onClick={handleSetProfile}>
            Set
          </Button>
        </CardContent>
      </Card>
    )
  }

  if (!report) return <p className="text-muted-foreground">Loading…</p>

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold">{report.profile?.name}</h2>
        <p className="text-xs text-muted-foreground">
          Requirements version {report.profile?.version} · last verified {report.profile?.last_verified}
        </p>
      </div>

      {profileDetail?.notes && (
        <Card className="border-primary/30 bg-primary/5">
          <CardContent className="pt-4 text-sm">{profileDetail.notes}</CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-6">
          <ul className="flex flex-col gap-3">
            {report.results.map((result) => (
              <li key={result.requirement_id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <RequirementMark satisfied={result.satisfied} />
                  <span>
                    {result.label}
                    <span className="ml-2 text-xs text-muted-foreground">{result.detail}</span>
                  </span>
                </span>
                {result.type === "required_subject" && result.detail.startsWith("No subject mapped") && (
                  <MapSubjectPicker
                    requirementId={result.requirement_id}
                    subjects={subjects}
                    onMapped={reloadReport}
                  />
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {report.disclaimer && (
        <p className="text-xs text-muted-foreground">{report.disclaimer}</p>
      )}
    </div>
  )
}
