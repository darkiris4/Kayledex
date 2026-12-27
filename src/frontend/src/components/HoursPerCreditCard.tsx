import { useState } from "react"
import { api, type Settings } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

// How many hours the family takes one credit to stand for.
export function HoursPerCreditCard({
  settings,
  onSaved,
}: {
  settings: Settings
  onSaved: () => void
}) {
  const [hours, setHours] = useState(String(settings.hours_per_credit))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valid = Number.isInteger(Number(hours)) && Number(hours) >= 1 && Number(hours) <= 1000

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await api.settings.update(settings.family_id, { hours_per_credit: Number(hours) })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Credit</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="hours-per-credit">Hours per credit</Label>
          <Input
            id="hours-per-credit"
            type="number"
            min="1"
            max="1000"
            className="w-32"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            A curriculum with a credit shows its hours against this figure. It is a guide only:
            credit is never awarded or withheld by hours.
          </p>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button size="sm" className="self-start" onClick={save} disabled={saving || !valid}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </CardContent>
    </Card>
  )
}
