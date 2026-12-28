import { useState } from "react"
import { Group } from "@/components/ui/page"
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
      <Group>
        {notes.filter((note) => !deleted(`note:${note.id}`)).map((note) => (
          <li key={note.id} className="flex flex-col py-2 pr-2 pl-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditing(note)}
                className="min-h-11 min-w-0 flex-1 text-left break-words"
              >
                <span className="block font-semibold whitespace-pre-line">{note.text}</span>
                <span className="block text-[13px] text-muted-foreground">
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
      </Group>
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
