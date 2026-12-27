import { useCallback, useEffect, useState } from "react"
import { useStudents } from "@/context/StudentContext"
import { api, type RoutineItem, type Subject } from "@/lib/api"
import { formatMinutes, formatTime } from "@/lib/format"
import { describeDays } from "@/lib/weekdays"
import { BackToSettings } from "@/pages/SettingsHome"
import { ActionMenu } from "@/components/ActionMenu"
import { RoutineItemDialog } from "@/components/RoutineItemDialog"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"

export function Routine() {
  const { activeStudent } = useStudents()
  if (!activeStudent) return null
  return (
    <StudentRoutine
      key={activeStudent.id}
      studentId={activeStudent.id}
      familyId={activeStudent.family_id}
      name={activeStudent.name}
    />
  )
}

function StudentRoutine({
  studentId,
  familyId,
  name,
}: {
  studentId: string
  familyId: string
  name: string
}) {
  const [items, setItems] = useState<RoutineItem[] | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  // An item being edited, or true while one is being added.
  const [editing, setEditing] = useState<RoutineItem | true | null>(null)

  const reload = useCallback(() => {
    api.routine.items(studentId).then(setItems)
  }, [studentId])

  useEffect(() => {
    reload()
    api.subjects.list(familyId).then(setSubjects)
  }, [reload, familyId])

  const deleted = useDeleted()
  useOnDeleted(reload)
  const shown = items?.filter((i) => !deleted(`routine:${i.id}`))

  async function move(index: number, by: number) {
    if (!items || !shown) return
    const ids = shown.map((i) => i.id)
    ids.splice(index + by, 0, ...ids.splice(index, 1))
    // The order covers every item, so one waiting to be removed goes last.
    ids.push(...items.filter((i) => !shown.includes(i)).map((i) => i.id))
    setItems(await api.routine.reorder(studentId, ids))
  }

  function remove(item: RoutineItem, subject: string) {
    deleteWithUndo({
      key: `routine:${item.id}`,
      message: `Removed ${subject} from the routine. Logged activities are kept.`,
      remove: () => api.routine.delete(item.id),
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToSettings />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Daily routine</h2>
        <Button size="sm" onClick={() => setEditing(true)}>
          + Add to Routine
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        The subjects {name} usually does. Today offers each day's items to log with one tap; only
        what is logged counts. Items with a start time show in time order, ahead of the rest.
      </p>

      {shown?.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing in the routine yet.</p>
      )}
      {shown && shown.length > 0 && (
        <Card className="gap-0 divide-y py-0">
          {shown.map((item, index) => {
            const subject = subjects.find((s) => s.id === item.subject_id)?.name ?? ""
            const details = [
              describeDays(item.weekdays),
              item.start_time && formatTime(item.start_time),
              item.duration_minutes && formatMinutes(item.duration_minutes),
              item.activity_description,
            ].filter(Boolean)
            return (
              <div key={item.id} className="flex items-center gap-2 px-2 py-1">
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded-md px-2 text-left hover:bg-muted"
                >
                  <span className="text-sm font-medium">{subject}</span>
                  <span className="text-xs break-words text-muted-foreground">
                    {details.join(" · ")}
                  </span>
                </button>
                <ActionMenu
                  label={`Actions for ${subject}`}
                  actions={[
                    { label: "Edit", onSelect: () => setEditing(item) },
                    ...(index > 0 ? [{ label: "Move up", onSelect: () => move(index, -1) }] : []),
                    ...(index < shown.length - 1
                      ? [{ label: "Move down", onSelect: () => move(index, 1) }]
                      : []),
                    { label: "Delete", onSelect: () => remove(item, subject), destructive: true },
                  ]}
                />
              </div>
            )
          })}
        </Card>
      )}

      {editing && (
        <RoutineItemDialog
          studentId={studentId}
          familyId={familyId}
          item={editing === true ? undefined : editing}
          onSaved={reload}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}
