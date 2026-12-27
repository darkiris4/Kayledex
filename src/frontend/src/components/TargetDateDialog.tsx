import { useState } from "react"
import { api, type Enrollment } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

// Sets or removes the date a family would like a curriculum finished by.
export function TargetDateDialog({
  enrollment,
  onSaved,
  onClose,
}: {
  enrollment: Enrollment
  onSaved: () => void
  onClose: () => void
}) {
  const [date, setDate] = useState(enrollment.target_date ?? "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(target: string | null) {
    setSaving(true)
    setError(null)
    try {
      await api.enrollments.update(enrollment.id, { target_date: target })
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug break-words">
            Target date: {enrollment.name}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="target-date">Finish by</Label>
          <Input
            id="target-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Optional. It only shows how the recent pace compares; nothing is scheduled.
          </p>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          {enrollment.target_date && (
            <Button variant="outline" disabled={saving} onClick={() => save(null)}>
              Remove target
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={saving || !date} onClick={() => save(date)}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
