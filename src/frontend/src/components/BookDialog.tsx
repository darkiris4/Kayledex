import { useState } from "react"
import { api, type Book } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export function BookDialog({
  studentId,
  book,
  onSaved,
  onClose,
}: {
  studentId: string
  book?: Book
  onSaved: () => void
  onClose: () => void
}) {
  const [title, setTitle] = useState(book?.title ?? "")
  const [author, setAuthor] = useState(book?.author ?? "")
  const [started, setStarted] = useState(book?.started_date ?? "")
  const [finished, setFinished] = useState(book?.finished_date ?? "")
  const [notes, setNotes] = useState(book?.notes ?? "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const backwards = Boolean(started && finished && finished < started)

  async function save(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    const data = {
      title,
      author: author || null,
      started_date: started || null,
      finished_date: finished || null,
      notes: notes || null,
    }
    try {
      if (book) await api.readingLog.update(book.id, data)
      else await api.readingLog.add(studentId, data)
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
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{book ? "Edit Book" : "Add Book"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="book-title">Title</Label>
            <Input id="book-title" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="book-author">Author (optional)</Label>
            <Input id="book-author" maxLength={200} value={author} onChange={(e) => setAuthor(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="book-started">Started</Label>
              <Input id="book-started" type="date" value={started} onChange={(e) => setStarted(e.target.value)} />
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Label htmlFor="book-finished">Finished</Label>
              <Input id="book-finished" type="date" value={finished} onChange={(e) => setFinished(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="book-notes">Notes (optional)</Label>
            <Textarea id="book-notes" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {backwards && (
            <p className="text-sm text-muted-foreground">
              A book is finished on or after the day it was started.
            </p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !title.trim() || backwards}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
