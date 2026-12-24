import { useState } from "react"
import { api, type PastLink } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

// Links activities logged without a curriculum, showing what would change first.
export function PastActivitiesCard({ studentId, name }: { studentId: string; name: string }) {
  const [links, setLinks] = useState<PastLink[] | null>(null)
  const [linked, setLinked] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<void>) {
    setSaving(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed")
    } finally {
      setSaving(false)
    }
  }

  const preview = () =>
    run(async () => {
      setLinked(null)
      setLinks(await api.instructionRecords.pastLinks(studentId))
    })

  const apply = (chosen: PastLink[]) =>
    run(async () => {
      const result = await api.instructionRecords.applyPastLinks(
        studentId,
        chosen.map((link) => link.record_id),
      )
      setLinks(null)
      setLinked(result.linked_count)
    })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Past Activities</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Link {name}'s activities that have no curriculum, where the subject had exactly one
          curriculum in use on the day. Lessons are left as they are.
        </p>
        {links?.length === 0 && <p className="text-sm">There is nothing to link.</p>}
        {links && links.length > 0 && (
          <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto text-sm">
            {links.map((link) => (
              <li key={link.record_id}>
                {link.date}: {link.activity_description ?? "Activity"} → {link.enrollment_name}
              </li>
            ))}
          </ul>
        )}
        {linked != null && (
          <p className="text-sm">
            Linked {linked} {linked === 1 ? "activity" : "activities"}.
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={preview} disabled={saving}>
            Preview
          </Button>
          {links && links.length > 0 && (
            <Button size="sm" onClick={() => apply(links)} disabled={saving}>
              Link {links.length} {links.length === 1 ? "activity" : "activities"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
