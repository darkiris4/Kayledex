import { useCallback, useEffect, useState } from "react"
import { BackToSettings } from "@/pages/SettingsHome"
import { useStudents } from "@/context/StudentContext"
import { api, type SchoolYear, type Student, type Subject } from "@/lib/api"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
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
    <div className="flex flex-col gap-2 pointer-coarse:gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">School Years</span>
        <AddSchoolYearDialog studentId={student.id} onAdded={reload} />
      </div>
      {years.length === 0 ? (
        <p className="text-sm text-muted-foreground">No school years yet.</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {years.map((y) => (
            <li key={y.id} className="flex items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => setEditing(y)}
                className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-2 rounded-md px-1 text-left hover:bg-muted"
              >
                <span>
                  {y.name} ({y.start_date} &ndash; {y.end_date})
                </span>
                {y.active && (
                  <Badge variant="secondary" className="text-xs">
                    Active
                  </Badge>
                )}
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
        className="block h-24 w-24 cursor-pointer overflow-hidden rounded-full border bg-muted"
        title="Change photo"
      >
        {student.photo_path ? (
          <img
            src={`${api.students.photoUrl(student.id)}?v=${student.photo_path}`}
            alt={student.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-3xl font-medium text-muted-foreground">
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
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <StudentPhoto student={student} uploading={uploading} onUpload={uploadPhoto} />
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="min-h-11 min-w-0 flex-1 rounded-md px-1 text-left hover:bg-muted"
          >
            <CardTitle className="flex items-center gap-2">
              {student.name}
              {!student.active && (
                <Badge variant="secondary" className="text-xs">
                  Inactive
                </Badge>
              )}
            </CardTitle>
            {student.grade_level && <p className="text-sm text-muted-foreground">{student.grade_level}</p>}
          </button>
        </div>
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
      </CardHeader>
      <CardContent>
        <StudentSchoolYears student={student} />
      </CardContent>
    </Card>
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
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Subjects</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {subjects.length === 0 ? (
          <p className="text-sm text-muted-foreground">No subjects yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2 pointer-coarse:gap-y-4">
            {subjects.map((s) => (
              <li
                key={s.id}
                className="flex items-center gap-1 rounded bg-muted px-2 py-1 text-sm"
              >
                {s.name}
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  className="text-muted-foreground hover:text-destructive"
                  aria-label={`Remove ${s.name}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2 pointer-coarse:items-center">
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
      </CardContent>
    </Card>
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
    <div className="flex flex-col gap-4">
      <BackToSettings />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Students</h2>
        <AddStudentDialog familyId={activeStudent.family_id} onSaved={handleChanged} />
      </div>

      <div className="flex flex-col gap-4">
        {students.map((student) => (
          <StudentCard
            key={student.id}
            family_id={activeStudent.family_id}
            student={student}
            onChanged={handleChanged}
          />
        ))}
      </div>

      <SubjectsCard familyId={activeStudent.family_id} />
    </div>
  )
}
