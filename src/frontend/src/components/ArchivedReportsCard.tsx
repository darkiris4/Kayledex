import { api, type ArchivedReport } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { ActionMenu } from "@/components/ActionMenu"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

// The reports kept as files, each with the date it was made and the hash of the file.
export function ArchivedReportsCard({
  reports,
  onChanged,
}: {
  reports: ArchivedReport[]
  onChanged: () => void
}) {
  if (reports.length === 0) return null

  async function remove(report: ArchivedReport) {
    if (!window.confirm(`Delete the archived "${report.title}"? The file cannot be recovered.`)) {
      return
    }
    try {
      await api.archivedReports.delete(report.id)
      onChanged()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete")
    }
  }

  return (
    <Card role="region" aria-label="Archived reports">
      <CardHeader>
        <CardTitle className="text-base">Archived reports</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {reports.map((report) => (
            <li key={report.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0 break-words">
                <p className="font-medium">{report.title}</p>
                <p className="text-sm text-muted-foreground">
                  Archived {toDateString(new Date(report.created_at))}
                </p>
                <p className="text-xs break-all text-muted-foreground">SHA-256 {report.sha256}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button asChild size="sm" variant="outline">
                  <a href={api.archivedReports.downloadUrl(report.id)}>Download</a>
                </Button>
                <ActionMenu
                  label={`Actions for archived ${report.title}`}
                  actions={[{ label: "Delete", onSelect: () => remove(report), destructive: true }]}
                />
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
