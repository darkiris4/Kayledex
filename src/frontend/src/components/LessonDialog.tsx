import { Plus } from "lucide-react"
import { useEffect, useState } from "react"
import { api, type Lesson, type LessonStatus } from "@/lib/api"
import { LESSON_STATUS_LABELS } from "@/lib/enrollments"
import { useDialogState } from "@/lib/useDialogState"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface LessonDialogProps {
  enrollmentId: string
  onSaved: () => void
  lesson?: Lesson
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function LessonDialog({
  enrollmentId,
  onSaved,
  lesson,
  open: controlledOpen,
  onOpenChange,
}: LessonDialogProps) {
  const { open, setOpen, controlled } = useDialogState(controlledOpen, onOpenChange)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [minutes, setMinutes] = useState("")
  const [notes, setNotes] = useState("")
  const [status, setStatus] = useState<LessonStatus>("not_started")
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setName(lesson?.name ?? "")
    setDescription(lesson?.description ?? "")
    setMinutes(lesson?.estimated_minutes?.toString() ?? "")
    setNotes(lesson?.notes ?? "")
    setStatus(lesson?.status ?? "not_started")
    setReason(lesson?.reason ?? "")
    setError(null)
  }, [open, lesson])

  async function handleSave() {
    if (!name) return
    setSaving(true)
    setError(null)
    try {
      const definition = {
        name,
        description: description || null,
        estimated_minutes: minutes ? Number(minutes) : null,
        notes: notes || null,
      }
      if (lesson) {
        const statusChanged = status !== lesson.status || (reason || null) !== lesson.reason
        await api.enrollments.updateLesson(enrollmentId, lesson.number, {
          ...definition,
          ...(statusChanged ? { status, reason: reason || null } : {}),
        })
      } else {
        await api.enrollments.addLesson(enrollmentId, definition)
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
      {!controlled && (
        <DialogTrigger asChild>
          <Button variant="outline">
            <Plus />
            Add lesson
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{lesson ? `Lesson ${lesson.number}` : "Add Lesson"}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Name</Label>
            <Input
              placeholder="e.g. Adding fractions"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {lesson && (
            <div className="flex flex-col gap-2">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as LessonStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(LESSON_STATUS_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {status === "excused" && (
            <div className="flex flex-col gap-2">
              <Label>Reason (optional)</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label>Estimated Duration (min)</Label>
            <Input type="number" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Description (optional)</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Notes (optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!name || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
