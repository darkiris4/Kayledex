import { useEffect, useState } from "react"
import { api, type Enrollment, type Subject, type SubjectNote } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { useDialogState } from "@/lib/useDialogState"
import { CurriculumSelect } from "@/components/CurriculumSelect"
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

interface NoteDialogProps {
  studentId: string
  subjects: Subject[]
  enrollments: Enrollment[]
  onSaved: () => void
  // Edited when given; otherwise a new note is written.
  note?: SubjectNote
  // The subject of a new note, where the place it is added from already says it.
  subjectId?: string
  // The curriculum a new note starts with.
  enrollmentId?: string
  // A text link rather than a button, where it is offered under many lists.
  quiet?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function NoteDialog({
  studentId,
  subjects,
  enrollments,
  onSaved,
  note,
  subjectId: fixedSubjectId,
  enrollmentId: fixedEnrollmentId,
  quiet = false,
  open: controlledOpen,
  onOpenChange,
}: NoteDialogProps) {
  const { open, setOpen, controlled } = useDialogState(controlledOpen, onOpenChange)
  const [subjectId, setSubjectId] = useState("")
  const [enrollmentId, setEnrollmentId] = useState("")
  const [date, setDate] = useState("")
  const [text, setText] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSubjectId(note?.subject_id ?? fixedSubjectId ?? "")
    setEnrollmentId(note ? (note.enrollment_id ?? "") : (fixedEnrollmentId ?? ""))
    setDate(note?.date ?? toDateString(new Date()))
    setText(note?.text ?? "")
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, note?.id])

  const ready = Boolean(subjectId && date && text.trim())

  async function handleSave() {
    if (!ready) return
    setSaving(true)
    setError(null)
    const data = {
      subject_id: subjectId,
      enrollment_id: enrollmentId || null,
      date,
      text,
    }
    try {
      if (note) await api.subjectNotes.update(note.id, data)
      else await api.subjectNotes.create({ student_id: studentId, ...data })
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
          <Button variant={quiet ? "ghost" : "secondary"} className={quiet ? "text-primary" : undefined}>
            Add a note
          </Button>
        </DialogTrigger>
      )}
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{note ? "Edit Note" : "Add a Note"}</DialogTitle>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          {(note || !fixedSubjectId) && (
            <div className="flex flex-col gap-2">
              <Label>Subject</Label>
              <Select
                value={subjectId}
                onValueChange={(value) => {
                  setSubjectId(value)
                  setEnrollmentId("")
                }}
              >
                <SelectTrigger aria-label="Subject" className="w-full">
                  <SelectValue placeholder="Select a subject" />
                </SelectTrigger>
                <SelectContent>
                  {subjects.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="note-text">Note</Label>
            <Textarea
              id="note-text"
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="note-date">Date</Label>
            <Input
              id="note-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <CurriculumSelect
            choices={enrollments.filter((e) => e.subject_id === subjectId)}
            value={enrollmentId}
            onChange={setEnrollmentId}
          />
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
