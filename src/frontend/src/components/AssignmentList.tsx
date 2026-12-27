import { useState } from "react"
import { api, type Assessment, type Enrollment, type Subject } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { ActionMenu } from "@/components/ActionMenu"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { AttachmentManager } from "@/components/AttachmentManager"
import { Draggable } from "@/components/Draggable"
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"

interface AssignmentListProps {
  assignments: Assessment[]
  subjects: Subject[]
  enrollments: Enrollment[]
  onChanged: () => void
  // Off where every row belongs to the same day.
  showDate?: boolean
  // Leaves out the subject and curriculum, on the page that is about one curriculum.
  withinCurriculum?: boolean
  // Offers each row for moving to another curriculum, by a menu item and by dragging.
  // Needs a surrounding drag area.
  onMove?: (assignment: Assessment) => void
}

export function AssignmentList({
  assignments,
  subjects,
  enrollments,
  onChanged,
  showDate = true,
  withinCurriculum = false,
  onMove,
}: AssignmentListProps) {
  const [editing, setEditing] = useState<Assessment | null>(null)

  const deleted = useDeleted()
  useOnDeleted(onChanged)

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
      onChanged()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to save")
    }
  }

  function remove(assignment: Assessment) {
    deleteWithUndo({
      key: `assignment:${assignment.id}`,
      message: `Removed ${assignment.name}`,
      remove: () => api.assessments.delete(assignment.id),
    })
  }

  return (
    <>
      <ul className="flex flex-col gap-3">
        {assignments.filter((a) => !deleted(`assignment:${a.id}`)).map((a) => {
          const subjectName = withinCurriculum
            ? undefined
            : subjects.find((s) => s.id === a.subject_id)?.name
          const curriculumName = withinCurriculum
            ? undefined
            : enrollments.find((e) => e.id === a.enrollment_id)?.name
          const done = a.status === "done"
          const open = (
            <button
              type="button"
              onClick={() => setEditing(a)}
              className="min-h-11 w-full min-w-0 flex-1 rounded-md px-1 text-left hover:bg-muted"
            >
              {showDate ? `${a.date ?? "To do"} — ` : ""}
              {subjectName ? `${subjectName}: ` : ""}
              {a.name}
              {a.points_earned != null && a.points_possible != null
                ? ` (${a.points_earned}/${a.points_possible})`
                : ""}
              {curriculumName && (
                <span className="ml-2 text-xs text-muted-foreground">{curriculumName}</span>
              )}
            </button>
          )
          return (
            <li key={a.id} className="flex flex-col gap-1 pointer-coarse:gap-3 text-sm">
              <div className="flex items-center gap-2 pointer-coarse:gap-4">
                <Checkbox
                  aria-label={`${a.name} done`}
                  checked={done}
                  // A scored assignment is done; its score is cleared by editing it.
                  disabled={a.points_earned != null}
                  onCheckedChange={() =>
                    run(() => api.assessments.update(a.id, { status: done ? "todo" : "done" }))
                  }
                />
                {onMove ? (
                  <Draggable dragId={`assignment:${a.id}`} label={a.name} className="flex-1">
                    {open}
                  </Draggable>
                ) : (
                  open
                )}
                {a.percentage != null && (
                  <Badge variant="secondary">
                    {a.percentage}%{a.letter_grade ? ` · ${a.letter_grade}` : ""}
                  </Badge>
                )}
                <ActionMenu
                  label={`Actions for ${a.name}`}
                  actions={[
                    { label: "Edit", onSelect: () => setEditing(a) },
                    ...(onMove
                      ? [{ label: "Move to curriculum…", onSelect: () => onMove(a) }]
                      : []),
                    { label: "Remove", onSelect: () => remove(a), destructive: true },
                  ]}
                />
              </div>
              <AttachmentManager associatedType="assessment" associatedId={a.id} />
            </li>
          )
        })}
      </ul>
      {editing && (
        <AssignmentDialog
          studentId={editing.student_id}
          subjects={subjects}
          enrollments={enrollments}
          assignment={editing}
          onSaved={onChanged}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}
    </>
  )
}
