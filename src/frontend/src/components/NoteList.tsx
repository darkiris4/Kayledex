import { useState } from "react"
import { api, type Enrollment, type Subject, type SubjectNote } from "@/lib/api"
import { ActionMenu } from "@/components/ActionMenu"
import { AttachmentManager } from "@/components/AttachmentManager"
import { NoteDialog } from "@/components/NoteDialog"
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"

interface NoteListProps {
  notes: SubjectNote[]
  subjects: Subject[]
  enrollments: Enrollment[]
  onChanged: () => void
  // Leaves out the subject, where the list is already under it.
  withinSubject?: boolean
}

export function NoteList({
  notes,
  subjects,
  enrollments,
  onChanged,
  withinSubject = false,
}: NoteListProps) {
  const [editing, setEditing] = useState<SubjectNote | null>(null)

  const deleted = useDeleted()
  useOnDeleted(onChanged)

  function remove(note: SubjectNote) {
    deleteWithUndo({
      key: `note:${note.id}`,
      message: "Note deleted",
      remove: () => api.subjectNotes.delete(note.id),
    })
  }

  return (
    <>
      <ul className="flex flex-col divide-y">
        {notes.filter((note) => !deleted(`note:${note.id}`)).map((note) => (
          <li key={note.id} className="flex flex-col gap-1 py-2 pointer-coarse:gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(note)}
                className="min-h-11 min-w-0 flex-1 rounded-md px-1 text-left break-words hover:bg-muted"
              >
                <span className="block whitespace-pre-line">{note.text}</span>
                <span className="block text-xs text-muted-foreground">
                  {[
                    withinSubject ? null : subjects.find((s) => s.id === note.subject_id)?.name,
                    note.date,
                    enrollments.find((e) => e.id === note.enrollment_id)?.name,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
              <ActionMenu
                label={`Actions for note of ${note.date}`}
                actions={[
                  { label: "Edit", onSelect: () => setEditing(note) },
                  { label: "Delete", onSelect: () => remove(note), destructive: true },
                ]}
              />
            </div>
            <AttachmentManager associatedType="subject_note" associatedId={note.id} />
          </li>
        ))}
      </ul>
      {editing && (
        <NoteDialog
          studentId={editing.student_id}
          subjects={subjects}
          enrollments={enrollments}
          note={editing}
          onSaved={onChanged}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}
    </>
  )
}
