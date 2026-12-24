import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog"

interface BulkLessonsDialogProps {
  enrollmentId: string
  action: "complete" | "excuse"
  onSaved: () => void
}

export function BulkLessonsDialog({ enrollmentId, action, onSaved }: BulkLessonsDialogProps) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const excusing = action === "excuse"
  const title = excusing ? "Excuse lessons" : "Complete through"

  useEffect(() => {
    if (!open) return
    setFrom("")
    setTo("")
    setReason("")
    setError(null)
  }, [open])

  const ready = Number(to) >= 1 && (!excusing || (Number(from) >= 1 && Number(from) <= Number(to)))

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      if (excusing) {
        await api.enrollments.excuse(enrollmentId, Number(from), Number(to), reason || undefined)
      } else {
        await api.enrollments.completeThrough(enrollmentId, Number(to))
      }
      setOpen(false)
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          {title}…
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {excusing && (
            <div className="flex flex-col gap-2">
              <Label>From lesson</Label>
              <Input type="number" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label>{excusing ? "To lesson" : "Lesson number"}</Label>
            <Input type="number" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          {excusing && (
            <div className="flex flex-col gap-2">
              <Label>Reason (optional)</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
          {!excusing && (
            <p className="text-xs text-muted-foreground">
              Marks no school day, for work done before it was recorded.
            </p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!ready || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
