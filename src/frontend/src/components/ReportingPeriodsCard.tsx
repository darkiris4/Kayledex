import { useCallback, useEffect, useState } from "react"
import { api, type ReportingPeriod, type Student } from "@/lib/api"
import { ActionMenu } from "@/components/ActionMenu"
import { ReportingPeriodDialog } from "@/components/ReportingPeriodDialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

// The family's named date ranges for progress reports.
export function ReportingPeriodsCard({
  familyId,
  students,
}: {
  familyId: string
  students: Student[]
}) {
  const [periods, setPeriods] = useState<ReportingPeriod[]>([])
  // "new" while adding.
  const [editing, setEditing] = useState<ReportingPeriod | "new" | null>(null)

  const reload = useCallback(() => {
    api.reportingPeriods.list(familyId).then(setPeriods)
  }, [familyId])

  useEffect(() => {
    reload()
  }, [reload])

  async function remove(period: ReportingPeriod) {
    if (!window.confirm(`Remove "${period.name}"? The work dated in it stays.`)) return
    try {
      await api.reportingPeriods.delete(period.id)
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to remove")
    }
  }

  const forWhom = (period: ReportingPeriod) =>
    students.find((s) => s.id === period.student_id)?.name ?? "All students"

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">Reporting periods</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
          + Add Period
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Optional. A period is a range of dates to report on, under Records. It changes nothing
          else and need not match a school year.
        </p>
        {periods.length > 0 && (
          <ul className="flex flex-col divide-y">
            {periods.map((period) => (
              <li key={period.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0 break-words">
                  <p className="font-medium">{period.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {period.start_date} to {period.end_date} · {forWhom(period)}
                  </p>
                </div>
                <ActionMenu
                  label={`Actions for ${period.name}`}
                  actions={[
                    { label: "Edit", onSelect: () => setEditing(period) },
                    { label: "Remove", onSelect: () => remove(period), destructive: true },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {editing && (
        <ReportingPeriodDialog
          familyId={familyId}
          students={students.filter((s) => s.family_id === familyId)}
          period={editing === "new" ? undefined : editing}
          onSaved={reload}
          onClose={() => setEditing(null)}
        />
      )}
    </Card>
  )
}
