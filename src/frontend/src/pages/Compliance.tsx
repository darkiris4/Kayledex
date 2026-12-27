import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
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
import { RequirementRow } from "@/components/RequirementRow"
import { SubjectChip } from "@/components/SubjectChip"
import { DragArea } from "@/lib/drag"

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
    api.subjects
      .list(activeStudent.family_id)
      .then((list) => setSubjects(list.sort((a, b) => a.name.localeCompare(b.name))))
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

  const reloadProfile = useCallback(() => {
    if (!schoolYear?.compliance_profile_id) {
      setProfileDetail(null)
      return
    }
    api.compliance.getProfile(schoolYear.compliance_profile_id).then(setProfileDetail)
  }, [schoolYear?.compliance_profile_id])

  useEffect(() => {
    reloadProfile()
  }, [reloadProfile])

  function reloadMappings() {
    reloadReport()
    reloadProfile()
  }

  // The profile lists the subjects of every family, so only this family's are shown.
  function mappedSubjects(requirementId: string) {
    const requirement = profileDetail?.requirements.find((r) => r.id === requirementId)
    return subjects.filter((s) => requirement?.mapped_subject_ids.includes(s.id))
  }

  // The page is read again whether or not the change was made, as a move is two requests.
  async function change(action: () => Promise<unknown>) {
    try {
      await action()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to save")
    }
    reloadMappings()
  }

  async function map(requirementId: string, subjectId: string) {
    await change(() => api.compliance.mapSubject(requirementId, subjectId))
  }

  async function unmap(requirementId: string, subjectId: string) {
    await change(() => api.compliance.unmapSubject(requirementId, subjectId))
  }

  // A chip from the list of subjects is "subject:<subject>", and a mapped one is
  // "mapped:<requirement>:<subject>". A mapped chip dropped on another requirement moves
  // there, and one dropped outside the requirements is unmapped.
  async function handleDrop(sourceId: string, targetId: string | null) {
    const [kind, ...ids] = sourceId.split(":")
    const from = kind === "mapped" ? ids[0] : null
    const subjectId = ids[ids.length - 1]
    const to = targetId?.split(":")[1] ?? null
    if (to === from) return
    await change(async () => {
      if (to) await api.compliance.mapSubject(to, subjectId)
      if (from) await api.compliance.unmapSubject(from, subjectId)
    })
  }

  async function handleSetProfile() {
    if (!schoolYear || !selectedProfileId) return
    const updated = await api.schoolYears.update(schoolYear.id, {
      compliance_profile_id: selectedProfileId,
    })
    setSchoolYear(updated)
  }

  if (!activeStudent) return null

  if (!schoolYear) {
    return (
      <p className="text-muted-foreground">
        No school year covers today's date yet.{" "}
        <Link to="/settings/students" className="underline">
          Add one for {activeStudent.name}
        </Link>
        .
      </p>
    )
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

      <DragArea onDrop={handleDrop}>
        <div className="flex flex-col gap-4 lg:flex-row-reverse lg:items-start">
          {subjects.length > 0 && report.results.some((r) => r.type === "required_subject") && (
            <Card className="lg:sticky lg:top-4 lg:w-60 lg:shrink-0">
              <CardHeader>
                <CardTitle>Subjects</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <p className="text-xs text-muted-foreground">
                  Drag a subject onto a requirement, or choose it from the list in the
                  requirement.
                </p>
                <div role="group" aria-label="Subjects to map" className="flex flex-wrap gap-2">
                  {subjects.map((s) => (
                    <SubjectChip key={s.id} dragId={`subject:${s.id}`} name={s.name} />
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="min-w-0 flex-1">
            <CardContent className="pt-6">
              <ul aria-label="Requirements" className="flex flex-col gap-1">
                {report.results.map((result) => {
                  const mapped = mappedSubjects(result.requirement_id)
                  const unmapped = subjects.filter((s) => !mapped.includes(s))
                  return (
                    <RequirementRow key={result.requirement_id} result={result}>
                      {result.type === "required_subject" && (
                        <>
                          {mapped.map((s) => (
                            <SubjectChip
                              key={s.id}
                              dragId={`mapped:${result.requirement_id}:${s.id}`}
                              name={s.name}
                              removeLabel={`Unmap ${s.name} from ${result.label}`}
                              onRemove={() => unmap(result.requirement_id, s.id)}
                            />
                          ))}
                          {unmapped.length > 0 && (
                            <MapSubjectPicker
                              subjects={unmapped}
                              onMap={(subjectId) => map(result.requirement_id, subjectId)}
                            />
                          )}
                        </>
                      )}
                    </RequirementRow>
                  )
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      </DragArea>

      {report.disclaimer && (
        <p className="text-xs text-muted-foreground">{report.disclaimer}</p>
      )}
    </div>
  )
}
