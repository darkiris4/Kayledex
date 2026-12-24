import { useCallback, useEffect, useState } from "react"
import { api, type Course, type Curriculum, type Subject } from "@/lib/api"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { AddCourseDialog } from "@/components/AddCourseDialog"
import { AddCurriculumDialog } from "@/components/AddCurriculumDialog"
import { ActionMenu } from "@/components/ActionMenu"
import { CurriculumCard } from "@/components/CurriculumCard"

interface CourseCardProps {
  course: Course
  subjects: Subject[]
  onChanged: () => void
}

export function CourseCard({ course, subjects, onChanged }: CourseCardProps) {
  const [curricula, setCurricula] = useState<Curriculum[]>([])
  const [editing, setEditing] = useState(false)
  const subjectName = subjects.find((s) => s.id === course.subject_id)?.name

  const reloadCurricula = useCallback(() => {
    api.curricula.list(course.id).then(setCurricula)
  }, [course.id])

  useEffect(() => {
    reloadCurricula()
  }, [reloadCurricula])

  async function handleDelete() {
    if (!window.confirm(`Delete "${course.name}"? This also removes its curricula and lessons.`)) {
      return
    }
    await api.courses.delete(course.id)
    onChanged()
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="min-h-11 min-w-0 flex-1 rounded-md px-1 text-left hover:bg-muted"
        >
          <CardTitle>{course.name}</CardTitle>
          {subjectName && <p className="text-sm text-muted-foreground">{subjectName}</p>}
        </button>
        <div className="flex items-center gap-2">
          <AddCurriculumDialog courseId={course.id} onAdded={reloadCurricula} />
          <ActionMenu
            label={`Actions for ${course.name}`}
            actions={[
              { label: "Edit", onSelect: () => setEditing(true) },
              { label: "Delete", onSelect: handleDelete, destructive: true },
            ]}
          />
        </div>
        <AddCourseDialog
          schoolYearId={course.school_year_id}
          subjects={subjects}
          course={course}
          onAdded={onChanged}
          open={editing}
          onOpenChange={setEditing}
        />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {curricula.length === 0 ? (
          <p className="text-sm text-muted-foreground">No curriculum added yet.</p>
        ) : (
          curricula.map((curriculum) => (
            <CurriculumCard
              key={curriculum.id}
              curriculum={curriculum}
              onProgressChanged={reloadCurricula}
            />
          ))
        )}
      </CardContent>
    </Card>
  )
}
