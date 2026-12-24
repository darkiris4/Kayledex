import { useState } from "react"
import { type Enrollment, type Subject, type SubjectNote } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { NoteDialog } from "@/components/NoteDialog"
import { NoteList } from "@/components/NoteList"

interface SubjectNotesProps {
  studentId: string
  subjectId: string
  notes: SubjectNote[]
  subjects: Subject[]
  enrollments: Enrollment[]
  onChanged: () => void
}

// The notes of one subject, below its curricula. They start closed, and there is a
// count only where there are notes.
export function SubjectNotes({
  studentId,
  subjectId,
  notes,
  subjects,
  enrollments,
  onChanged,
}: SubjectNotesProps) {
  const [open, setOpen] = useState(false)
  const count = `${notes.length} ${notes.length === 1 ? "note" : "notes"}`
  return (
    <div className="flex flex-col gap-2 border-t pt-2">
      <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-3">
        <NoteDialog
          studentId={studentId}
          subjectId={subjectId}
          subjects={subjects}
          enrollments={enrollments}
          onSaved={onChanged}
        />
        {notes.length > 0 && (
          <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide notes" : `Show ${count}`}
          </Button>
        )}
      </div>
      {open && notes.length > 0 && (
        <NoteList
          notes={notes}
          subjects={subjects}
          enrollments={enrollments}
          onChanged={onChanged}
          withinSubject
        />
      )}
    </div>
  )
}
