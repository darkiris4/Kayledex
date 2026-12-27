import { useState } from "react"
import { api, type InstructionRecord } from "@/lib/api"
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

interface MoveActivityDialogProps {
  record: InstructionRecord
  // The day the activity is on.
  date: string
  onClose: () => void
  onMoved: () => void
}

export function MoveActivityDialog({ record, date, onClose, onMoved }: MoveActivityDialogProps) {
  const [to, setTo] = useState(date)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleMove() {
    setSaving(true)
    setError(null)
    try {
      await api.instructionRecords.update(record.id, { date: to })
      onMoved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to move")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move {record.activity_description ?? "activity"}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="move-to">Move to date</Label>
          <Input id="move-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleMove} disabled={!to || to === date || saving}>
            {saving ? "Moving…" : "Move"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
