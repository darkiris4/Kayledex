import { useState } from "react"
import { api, type Assessment, type Enrollment, type Subject } from "@/lib/api"
import { Group, Pill } from "@/components/ui/page"
import { formatDate } from "@/lib/dates"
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

  const shown = assignments.filter((a) => !deleted(`assignment:${a.id}`))

  return (
    <>
      {shown.length > 0 && (
        <Group>
          {shown.map((a) => {
            const subjectName = withinCurriculum
              ? undefined
              : subjects.find((s) => s.id === a.subject_id)?.name
            const curriculumName = withinCurriculum
              ? undefined
              : enrollments.find((e) => e.id === a.enrollment_id)?.name
            const done = a.status === "done"
            const scored = a.points_earned != null && a.points_possible != null
            const details = [
              a.type.charAt(0).toUpperCase() + a.type.slice(1),
              showDate && a.date && formatDate(a.date),
              scored
                ? `${a.points_earned}/${a.points_possible} points`
                : a.points_possible != null
                  ? `${a.points_possible} points`
                  : "not graded",
              subjectName,
              curriculumName,
            ].filter(Boolean)
            const open = (
              <button
                type="button"
                onClick={() => setEditing(a)}
                className="min-h-11 w-full min-w-0 flex-1 text-left"
              >
                <span className={`block font-semibold break-words ${done ? "text-muted-foreground" : ""}`}>
                  {a.name}
                </span>
                <span className="block text-[13px] break-words text-muted-foreground">
                  {details.join(" · ")}
                </span>
              </button>
            )
            return (
              <li key={a.id} className="flex flex-col py-1 pr-2 pl-4">
                <div className="flex min-h-12 items-center gap-3">
                  <Checkbox
                    aria-label={`${a.name} done`}
                    checked={done}
                    className="size-7 rounded-full disabled:opacity-100 data-checked:border-good data-checked:bg-good data-checked:text-white dark:data-checked:bg-good [&_svg]:size-4"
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
                  {a.percentage != null ? (
                    <Pill tone={a.percentage >= 90 ? "good" : "accent"}>
                      {a.percentage}%{a.letter_grade ? ` · ${a.letter_grade}` : ""}
                    </Pill>
                  ) : done && a.points_possible != null ? (
                    <Pill tone="warn">Add score</Pill>
                  ) : done ? null : (
                    <Pill>To do</Pill>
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
                <div className="-mt-2 pl-10">
                  <AttachmentManager associatedType="assessment" associatedId={a.id} />
                </div>
              </li>
            )
          })}
        </Group>
      )}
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
