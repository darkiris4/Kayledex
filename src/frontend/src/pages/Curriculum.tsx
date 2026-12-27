import { useCallback, useEffect, useState } from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import { ChevronLeft } from "lucide-react"
import { useStudents } from "@/context/StudentContext"
import { api, type Assessment, type Enrollment, type EnrollmentStatus, type Subject } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import {
  creditProgress,
  ENROLLMENT_STATUS_LABELS,
  gradeText,
  nextLessonText,
  reviewAction,
  timeLogged,
} from "@/lib/enrollments"
import { useCompletionReview } from "@/lib/useCompletionReview"
import { projectionText, targetText } from "@/lib/pace"
import { TargetDateDialog } from "@/components/TargetDateDialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionMenu } from "@/components/ActionMenu"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { AssignmentList } from "@/components/AssignmentList"
import { CompletionReviewDialog } from "@/components/CompletionReviewDialog"
import { CurriculumProgress } from "@/components/CurriculumProgress"
import { LessonCard } from "@/components/LessonCard"
import { LogActivityDialog } from "@/components/LogActivityDialog"
import { CurriculumDropTargets } from "@/components/CurriculumDropTargets"
import { MoveAssignmentDialog } from "@/components/MoveAssignmentDialog"
import { DragArea } from "@/lib/drag"
import { ScoreSheet } from "@/components/ScoreSheet"
import { useDeleted, useOnDeleted } from "@/lib/undo"
import { SettledNumber } from "@/components/SettledNumber"

// One curriculum of the active student: progress, time, grade, assignments and lessons.
export function Curriculum() {
  const { enrollmentId } = useParams()
  const { activeStudent } = useStudents()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [loaded, setLoaded] = useState<{ studentId: string; enrollments: Enrollment[] } | null>(null)
  const [assignments, setAssignments] = useState<Assessment[]>([])
  const [logging, setLogging] = useState(false)
  const [scoring, setScoring] = useState(false)
  const [targeting, setTargeting] = useState(false)
  const [moving, setMoving] = useState<Assessment | null>(null)
  const [notice, setNotice] = useState<{ on: string; text: string } | null>(null)

  const reload = useCallback(() => {
    if (!activeStudent) return
    api.enrollments
      .list(activeStudent.id)
      .then((enrollments) => setLoaded({ studentId: activeStudent.id, enrollments }))
    api.assessments.list(activeStudent.id).then(setAssignments)
  }, [activeStudent])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    if (activeStudent) api.subjects.list(activeStudent.family_id).then(setSubjects)
  }, [activeStudent])

  const deleted = useDeleted()
  useOnDeleted(reload)

  const current = loaded && loaded.studentId === activeStudent?.id ? loaded.enrollments : null
  const enrollment = current?.find((e) => e.id === enrollmentId)
  const { reviewing, review, close } = useCompletionReview(enrollment ? [enrollment] : [])

  if (!activeStudent || !current) return null
  // Removed, or another student's.
  if (!enrollment) return <Navigate to="/academics" replace />

  const own = assignments.filter(
    (a) => a.enrollment_id === enrollment.id && !deleted(`assignment:${a.id}`),
  )
  const unscored = own.filter((a) => a.points_earned == null)
  const subjectName = subjects.find((s) => s.id === enrollment.subject_id)?.name
  const grade = gradeText(enrollment)
  const nextLesson = nextLessonText(enrollment)
  const projection = projectionText(enrollment)
  const target = targetText(enrollment)
  // A curriculum with no fixed end has nothing to finish.
  const canTarget =
    enrollment.pace_shown &&
    enrollment.tracking !== "open" &&
    enrollment.status !== "completed" &&
    enrollment.status !== "set_aside"

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to save")
    }
  }

  const others = current
    .filter((e) => e.id !== enrollment.id)
    .map((e) => ({
      ...e,
      label: [subjects.find((s) => s.id === e.subject_id)?.name, e.name]
        .filter(Boolean)
        .join(": "),
    }))
    .sort((a, b) => a.label.localeCompare(b.label))

  function moved(assignment: Assessment, target: { label: string }) {
    const unlinked = assignment.lesson_number ? " It is no longer linked to a lesson." : ""
    setNotice({
      on: assignment.enrollment_id,
      text: `Moved ${assignment.name} to ${target.label}.${unlinked}`,
    })
    reload()
  }

  async function drop(sourceId: string, targetId: string | null) {
    const assignment = own.find((a) => `assignment:${a.id}` === sourceId)
    const target = others.find((e) => `curriculum:${e.id}` === targetId)
    if (!assignment || !target) return
    try {
      await api.assessments.update(assignment.id, { enrollment_id: target.id })
      moved(assignment, target)
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to move")
    }
  }

  function remove(target: Enrollment) {
    if (!window.confirm(`Remove "${target.name}" from this student?`)) return
    run(() => api.enrollments.delete(target.id))
  }

  return (
    <div className="flex flex-col gap-4">
      <Link
        to="/academics"
        className="-mb-2 flex min-h-11 items-center gap-1 self-start pr-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        Learning
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 break-words">
          <h2 className="text-xl font-semibold">{enrollment.name}</h2>
          <p className="text-sm text-muted-foreground">
            {[subjectName, enrollment.publisher].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={enrollment.status}
            onValueChange={(status) => {
              // Completing goes through the review, which marks nothing until confirmed.
              if (status === "completed") review(enrollment)
              else {
                run(() =>
                  api.enrollments.update(enrollment.id, { status: status as EnrollmentStatus }),
                )
              }
            }}
          >
            <SelectTrigger aria-label={`Status of ${enrollment.name}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(ENROLLMENT_STATUS_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ActionMenu
            label={`Actions for ${enrollment.name}`}
            actions={[
              ...reviewAction(enrollment, () => review(enrollment)),
              ...(canTarget
                ? [{ label: "Target date…", onSelect: () => setTargeting(true) }]
                : []),
              { label: "Remove", onSelect: () => remove(enrollment), destructive: true },
            ]}
          />
        </div>
      </div>

      <Card role="region" aria-label="Progress and time">
        <CardContent className="flex flex-col gap-3">
          <CurriculumProgress enrollment={enrollment} />
          {nextLesson && <p>{nextLesson}</p>}
          {(projection || target) && (
            <div className="text-sm text-muted-foreground">
              {projection && <p>{projection}</p>}
              {target && <p>{target}</p>}
            </div>
          )}
          {grade && enrollment.grade_percentage != null && (
            <p className="font-medium">
              <SettledNumber
                value={enrollment.grade_percentage}
                format={(value) => gradeText({ ...enrollment, grade_percentage: value }) ?? ""}
              />
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p>{timeLogged(enrollment)}</p>
              {creditProgress(enrollment) && (
                <p className="text-sm text-muted-foreground">{creditProgress(enrollment)}</p>
              )}
            </div>
            <Button size="sm" variant="outline" onClick={() => setLogging(true)}>
              Log time
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card role="region" aria-label="Assignments">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Assignments</CardTitle>
          <div className="flex flex-wrap items-center gap-2 pointer-coarse:gap-3">
            {unscored.length > 0 && (
              <Button size="sm" variant="outline" onClick={() => setScoring(true)}>
                Enter scores
              </Button>
            )}
            <AssignmentDialog
              studentId={activeStudent.id}
              subjects={subjects}
              enrollments={current}
              defaultEnrollmentId={enrollment.id}
              onSaved={reload}
            />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {notice?.on === enrollment.id && (
            <p role="status" className="text-sm text-muted-foreground">
              {notice.text}
            </p>
          )}
          {own.length === 0 ? (
            <p className="text-muted-foreground">No assignments yet.</p>
          ) : (
            <DragArea onDrop={drop}>
              <AssignmentList
                assignments={own}
                subjects={subjects}
                enrollments={current}
                onChanged={reload}
                onMove={others.length > 0 ? setMoving : undefined}
                withinCurriculum
              />
              <CurriculumDropTargets
                curricula={others.filter((e) => e.status !== "completed" && e.status !== "set_aside")}
              />
            </DragArea>
          )}
        </CardContent>
      </Card>

      {enrollment.tracking === "lessons" && (
        <LessonCard
          key={enrollment.id}
          enrollment={enrollment}
          subjects={subjects}
          onChanged={reload}
          onAssignmentAdded={reload}
        />
      )}

      <LogActivityDialog
        date={toDateString(new Date())}
        open={logging}
        onOpenChange={setLogging}
        onLogged={reload}
        preset={{ subjectId: enrollment.subject_id, enrollmentId: enrollment.id }}
      />

      {moving && (
        <MoveAssignmentDialog
          assignment={moving}
          curricula={others}
          onClose={() => setMoving(null)}
          onMoved={(target) => moved(moving, target)}
        />
      )}

      {targeting && (
        <TargetDateDialog
          enrollment={enrollment}
          onSaved={reload}
          onClose={() => setTargeting(false)}
        />
      )}

      {scoring && (
        <ScoreSheet assignments={unscored} onSaved={reload} onClose={() => setScoring(false)} />
      )}

      {reviewing && reviewing.id === enrollment.id && (
        <CompletionReviewDialog
          key={reviewing.id}
          enrollment={reviewing}
          familyId={activeStudent.family_id}
          onChanged={reload}
          onClose={() => close(reload)}
        />
      )}
    </div>
  )
}
