import { api, type ArchivedReport } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { ActionMenu } from "@/components/ActionMenu"
import { ACTION_ACCENT, Group, Section } from "@/components/ui/page"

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
    <Section title="Archived reports" label="Archived reports">
      <Group>
        {reports.map((report) => (
          <li key={report.id} className="flex items-center gap-2 py-2 pr-2 pl-4">
            <div className="min-w-0 flex-1 break-words">
              <p className="font-semibold">{report.title}</p>
              <p className="text-[13px] text-muted-foreground">
                Archived {toDateString(new Date(report.created_at))}
              </p>
              <p className="text-[11px] break-all text-muted-foreground">SHA-256 {report.sha256}</p>
            </div>
            <a className={ACTION_ACCENT} href={api.archivedReports.downloadUrl(report.id)}>
              Download
            </a>
            <ActionMenu
              label={`Actions for archived ${report.title}`}
              actions={[{ label: "Delete", onSelect: () => remove(report), destructive: true }]}
            />
          </li>
        ))}
      </Group>
    </Section>
  )
}
