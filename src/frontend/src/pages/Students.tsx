import { useCallback, useEffect, useState } from "react"
import { BackLink, GROUP, PageHeader, Pill, ROW, RowText, Screen } from "@/components/ui/page"
import { subjectColor } from "@/lib/subjects"
import { useStudents } from "@/context/StudentContext"
import { api, type SchoolYear, type Student, type Subject } from "@/lib/api"
import { Panel } from "@/components/Panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AddStudentDialog } from "@/components/AddStudentDialog"
import { AddSchoolYearDialog } from "@/components/AddSchoolYearDialog"
import { ActionMenu } from "@/components/ActionMenu"
import { compressImage } from "@/lib/imageCompression"

function StudentSchoolYears({ student }: { student: Student }) {
  const [years, setYears] = useState<SchoolYear[]>([])
  const [editing, setEditing] = useState<SchoolYear | null>(null)

  const reload = useCallback(() => {
    api.schoolYears.list(student.id).then(setYears)
  }, [student.id])

  useEffect(() => {
    reload()
  }, [reload])

  async function handleDelete(year: SchoolYear) {
    if (!window.confirm(`Delete school year "${year.name}"? Curricula, progress, assignments and logged activities are kept.`)) {
      return
    }
    try {
      await api.schoolYears.delete(year.id)
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete")
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2">
        <span className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
          School Years
        </span>
        <AddSchoolYearDialog studentId={student.id} onAdded={reload} />
      </div>
      {years.length === 0 ? (
        <p className="px-4 pb-3 text-muted-foreground">No school years yet.</p>
      ) : (
        <ul className="rows border-t">
          {years.map((y) => (
            <li key={y.id} className="flex items-center gap-2 pr-2">
              <button
                type="button"
                onClick={() => setEditing(y)}
                className={`${ROW} min-w-0 flex-1 flex-wrap pr-0 hover:bg-muted`}
              >
                <RowText title={y.name} detail={`${y.start_date} – ${y.end_date}`} />
                {y.active && <Pill tone="accent">Active</Pill>}
              </button>
              <ActionMenu
                label={`Actions for ${y.name}`}
                actions={[
                  { label: "Edit", onSelect: () => setEditing(y) },
                  ...(years.length > 1
                    ? [{ label: "Delete", onSelect: () => handleDelete(y), destructive: true }]
                    : []),
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <AddSchoolYearDialog
          studentId={student.id}
          schoolYear={editing}
          onAdded={reload}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}
    </div>
  )
}

// Reports a change that the server turned down or that did not reach it.
async function attempt(action: () => Promise<unknown>) {
  try {
    await action()
  } catch (err) {
    window.alert(err instanceof Error ? err.message : "Failed to save")
  }
}

const photoInputId = (student: Student) => `student-photo-${student.id}`

interface StudentPhotoProps {
  student: Student
  uploading: boolean
  onUpload: (file: File) => void
}

function StudentPhoto({ student, uploading, onUpload }: StudentPhotoProps) {
  const inputId = photoInputId(student)

  return (
    <div className="shrink-0">
      <label
        htmlFor={inputId}
        className="block size-14 cursor-pointer overflow-hidden rounded-full bg-soft"
        title="Change photo"
      >
        {student.photo_path ? (
          <img
            src={`${api.students.photoUrl(student.id)}?v=${student.photo_path}`}
            alt={student.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xl font-bold text-primary">
            {student.name.charAt(0).toUpperCase()}
          </div>
        )}
      </label>
      <input
        id={inputId}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        disabled={uploading}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onUpload(file)
          e.target.value = ""
        }}
      />
    </div>
  )
}

function StudentCard({ family_id, student, onChanged }: { family_id: string; student: Student; onChanged: () => void }) {
  const [editing, setEditing] = useState(false)

  const [uploading, setUploading] = useState(false)

  const change = (action: () => Promise<unknown>) =>
    attempt(async () => {
      await action()
      onChanged()
    })

  async function uploadPhoto(file: File) {
    setUploading(true)
    await change(async () => api.students.uploadPhoto(student.id, await compressImage(file, 800, 0.85)))
    setUploading(false)
  }

  const toggleActive = () =>
    change(() => api.students.update(student.id, { active: !student.active }))

  async function handleDelete() {
    if (
      !window.confirm(
        `Permanently delete ${student.name} and everything tied to them — school years, curriculum progress, logged activities, assignments, and attachments? This cannot be undone.`,
      )
    ) {
      return
    }
    await change(() => api.students.delete(student.id))
  }

  return (
    <section data-slot="card" className={GROUP}>
      <div className="flex items-center gap-3 py-2 pr-2 pl-4">
        <StudentPhoto student={student} uploading={uploading} onUpload={uploadPhoto} />
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="min-h-11 min-w-0 flex-1 rounded-md px-1 text-left break-words hover:bg-muted"
        >
          <span className="flex flex-wrap items-center gap-2 text-[17px] font-semibold">
            {student.name}
            {!student.active && <Pill>Inactive</Pill>}
          </span>
          {student.grade_level && (
            <span className="block text-[13px] text-muted-foreground">{student.grade_level}</span>
          )}
        </button>
        <ActionMenu
          label={`Actions for ${student.name}`}
          actions={[
            { label: "Edit", onSelect: () => setEditing(true) },
            {
              label: student.photo_path ? "Change photo" : "Add photo",
              onSelect: () => document.getElementById(photoInputId(student))?.click(),
            },
            ...(student.photo_path
              ? [
                  {
                    label: "Remove photo",
                    onSelect: () => change(() => api.students.deletePhoto(student.id)),
                  },
                ]
              : []),
            { label: student.active ? "Deactivate" : "Reactivate", onSelect: toggleActive },
            { label: "Delete", onSelect: handleDelete, destructive: true },
          ]}
        />
        <AddStudentDialog
          familyId={family_id}
          student={student}
          onSaved={onChanged}
          open={editing}
          onOpenChange={setEditing}
        />
      </div>
      <StudentSchoolYears student={student} />
    </section>
  )
}

function SubjectsCard({ familyId }: { familyId: string }) {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [newSubjectName, setNewSubjectName] = useState("")
  const [saving, setSaving] = useState(false)

  const reload = useCallback(() => {
    api.subjects.list(familyId).then(setSubjects)
  }, [familyId])

  useEffect(() => {
    reload()
  }, [reload])

  async function handleAdd() {
    if (!newSubjectName) return
    setSaving(true)
    await attempt(async () => {
      await api.subjects.create({ family_id: familyId, name: newSubjectName })
      setNewSubjectName("")
      reload()
    })
    setSaving(false)
  }

  async function handleDelete(id: string) {
    if (!window.confirm("Remove this subject?")) return
    try {
      await api.subjects.delete(id)
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete")
    }
  }

  return (
    <Panel title="Subjects">
        {subjects.length === 0 ? (
          <p className="text-sm text-muted-foreground">No subjects yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {subjects.map((s) => (
              <li
                key={s.id}
                className="flex min-h-11 items-center gap-2 rounded-full bg-muted pl-3.5 text-[14.5px] font-semibold break-words"
              >
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: subjectColor(s) }}
                />
                {s.name}
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="flex size-11 items-center justify-center rounded-full text-lg text-muted-foreground hover:text-destructive"
                  aria-label={`Remove ${s.name}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2">
          <Input
            placeholder="e.g. Mathematics"
            value={newSubjectName}
            onChange={(e) => setNewSubjectName(e.target.value)}
            className="max-w-64"
            onKeyDown={(e) => e.key === "Enter" && handleAdd()}
          />
          <Button size="sm" variant="outline" onClick={handleAdd} disabled={!newSubjectName || saving}>
            Add
          </Button>
        </div>
      
    </Panel>
  )
}

export function Students() {
  const { activeStudent, reload: reloadContext } = useStudents()
  const [students, setStudents] = useState<Student[]>([])

  // Local-only refresh: safe to call on mount and whenever the family changes.
  // Must NOT also call reloadContext() here — that flips the global `loading`
  // flag, which previously caused the whole app shell to unmount/remount on
  // every load, re-triggering this same effect and looping forever.
  const refresh = useCallback(() => {
    if (!activeStudent) return
    api.students.list(activeStudent.family_id).then(setStudents)
  }, [activeStudent])

  useEffect(() => {
    refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStudent?.family_id])

  // Used after an actual edit (add/update/toggle), so the global active-student
  // switcher picks up the change too — but only once per user action, not on mount.
  const handleChanged = useCallback(() => {
    refresh()
    reloadContext()
  }, [refresh, reloadContext])

  if (!activeStudent) return null

  return (
    <Screen>
      <BackLink to="/settings">Settings</BackLink>
      <PageHeader
        account={false}
        title="Students"
        actions={<AddStudentDialog familyId={activeStudent.family_id} onSaved={handleChanged} />}
      />

      {students.map((student) => (
        <StudentCard
          key={student.id}
          family_id={activeStudent.family_id}
          student={student}
          onChanged={handleChanged}
        />
      ))}

      <SubjectsCard familyId={activeStudent.family_id} />
    </Screen>
  )
}
