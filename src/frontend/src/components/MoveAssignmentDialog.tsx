import { useState } from "react"
import { api, type Assessment } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface Choice {
  id: string
  label: string
}

interface MoveAssignmentDialogProps {
  assignment: Assessment
  curricula: Choice[]
  onClose: () => void
  onMoved: (target: Choice) => void
}

export function MoveAssignmentDialog({
  assignment,
  curricula,
  onClose,
  onMoved,
}: MoveAssignmentDialogProps) {
  const [to, setTo] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleMove() {
    const target = curricula.find((c) => c.id === to)
    if (!target) return
    setSaving(true)
    setError(null)
    try {
      await api.assessments.update(assignment.id, { enrollment_id: target.id })
      onMoved(target)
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
          <DialogTitle>Move {assignment.name}</DialogTitle>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-2">
          <Label htmlFor="move-curriculum">Move to curriculum</Label>
          <Select value={to} onValueChange={setTo}>
            <SelectTrigger id="move-curriculum" className="w-full">
              <SelectValue placeholder="Select a curriculum" />
            </SelectTrigger>
            <SelectContent>
              {curricula.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleMove} disabled={!to || saving}>
            {saving ? "Moving…" : "Move"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
