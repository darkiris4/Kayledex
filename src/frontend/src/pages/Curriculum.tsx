import { useCallback, useEffect, useState } from "react"
import { Navigate, useParams, useSearchParams } from "react-router-dom"
import { Plus } from "lucide-react"
import {
  BackLink,
  Bar,
  Group,
  PageHeader,
  ROW,
  RowText,
  Screen,
  Section,
  Segmented,
  Stat,
} from "@/components/ui/page"
import { NoteDialog } from "@/components/NoteDialog"
import { NoteList } from "@/components/NoteList"
import { useStudents } from "@/context/StudentContext"
import {
  api,
  type Assessment,
  type Curriculum as CurriculumEntry,
  type Enrollment,
  type EnrollmentActivity,
  type EnrollmentStatus,
  type Subject,
  type SubjectNote,
} from "@/lib/api"
import { formatMinutes } from "@/lib/format"
import { gradeName } from "@/lib/gradeLevels"
import { formatDate, toDateString } from "@/lib/dates"
import {
  creditProgress,
  ENROLLMENT_STATUS_LABELS,
  nextLessonText,
  reviewAction,
  rowProgress,
} from "@/lib/enrollments"
import { useCompletionReview } from "@/lib/useCompletionReview"
import { projectionText, targetText } from "@/lib/pace"
import { TargetDateDialog } from "@/components/TargetDateDialog"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ActionMenu } from "@/components/ActionMenu"
import { AssignmentDialog } from "@/components/AssignmentDialog"
import { AssignmentList } from "@/components/AssignmentList"
import { CompletionReviewDialog } from "@/components/CompletionReviewDialog"
import { LessonCard } from "@/components/LessonCard"
import { LogActivityDialog } from "@/components/LogActivityDialog"
import { CurriculumDropTargets } from "@/components/CurriculumDropTargets"
import { MoveAssignmentDialog } from "@/components/MoveAssignmentDialog"
import { DragArea } from "@/lib/drag"
import { ScoreSheet } from "@/components/ScoreSheet"
import { useDeleted, useOnDeleted } from "@/lib/undo"
import { SettledNumber } from "@/components/SettledNumber"

const STAT = "text-[22px] leading-tight font-bold tracking-[-0.02em]"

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
  // A link to a lesson opens the page on its lessons.
  const [shownFirst] = useState(useSearchParams()[0].get("show"))
  const [section, setSection] = useState<"assignments" | "lessons" | "time">(
    shownFirst === "lessons" ? "lessons" : "assignments",
  )
  const [notes, setNotes] = useState<SubjectNote[]>([])
  const [library, setLibrary] = useState<CurriculumEntry[]>([])
  const [logged, setLogged] = useState<{ on: string; entries: EnrollmentActivity[] } | null>(null)

  const reloadNotes = useCallback(() => {
    if (activeStudent) api.subjectNotes.list(activeStudent.id).then(setNotes)
  }, [activeStudent])

  useEffect(() => {
    reloadNotes()
    if (activeStudent) api.curricula.list(activeStudent.family_id).then(setLibrary)
  }, [activeStudent, reloadNotes])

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

  // Read again whenever the curriculum is, as after logging time.
  useEffect(() => {
    if (!enrollment) return
    api.enrollments
      .activities(enrollment.id)
      .then((entries) => setLogged({ on: enrollment.id, entries }))
  }, [enrollment])

  if (!activeStudent || !current) return null
  // Removed, or another student's.
  if (!enrollment) return <Navigate to="/academics" replace />

  const own = assignments.filter(
    (a) => a.enrollment_id === enrollment.id && !deleted(`assignment:${a.id}`),
  )
  const unscored = own.filter((a) => a.points_earned == null)
  const activities =
    logged?.on === enrollment.id
      ? logged.entries.filter((a) => !deleted(`activity:${a.id}`))
      : null
  const subjectName = subjects.find((s) => s.id === enrollment.subject_id)?.name
  const gradeLevel = library.find((c) => c.id === enrollment.curriculum_id)?.grade_level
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

  const finish = reviewAction(enrollment, () => review(enrollment))[0]
  const percent = rowProgress(enrollment).percent
  const done = own.filter((a) => a.status === "done").length
  const sections = [
    { value: "assignments" as const, label: "Assignments" },
    ...(enrollment.tracking === "lessons" ? [{ value: "lessons" as const, label: "Lessons" }] : []),
    { value: "time" as const, label: "Time" },
  ]
  const shownSection = sections.some((s) => s.value === section) ? section : "assignments"
  const ownNotes = notes.filter((n) => n.enrollment_id === enrollment.id && n.student_id === activeStudent.id)

  return (
    <Screen>
      <BackLink to="/academics">Learning</BackLink>
      <PageHeader
        account={false}
        title={enrollment.name}
        sub={[
          subjectName,
          enrollment.publisher,
          gradeLevel && `${gradeName(gradeLevel)} curriculum`,
          gradeLevel && activeStudent.grade_level && `expected ${gradeName(activeStudent.grade_level)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <AssignmentDialog
              studentId={activeStudent.id}
              subjects={subjects}
              enrollments={current}
              defaultEnrollmentId={enrollment.id}
              onSaved={reload}
            />
            {finish && (
              <Button variant="secondary" onClick={finish.onSelect}>
                {finish.label === "Finish early…" ? "Finish…" : finish.label}
              </Button>
            )}
            <ActionMenu
              label={`Actions for ${enrollment.name}`}
              actions={[
                ...(canTarget
                  ? [{ label: "Target date…", onSelect: () => setTargeting(true) }]
                  : []),
                { label: "Remove", onSelect: () => remove(enrollment), destructive: true },
              ]}
            />
          </>
        }
      />

      <Card role="region" aria-label="Progress and time">
        <CardContent className="flex flex-col gap-3">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-3">
            <Stat label={enrollment.tracking === "goal" ? "Goal" : "Progress"}>
              <p className={STAT}>
                {enrollment.tracking === "lessons"
                  ? enrollment.lessons_total > 0
                    ? `${enrollment.lessons_completed} of ${enrollment.lessons_total}`
                    : "No lessons yet"
                  : enrollment.tracking === "goal"
                    ? enrollment.goal_hours
                      ? `${Math.floor(enrollment.minutes_logged / 60)} of ${enrollment.goal_hours} h`
                      : "No goal set"
                    : "No fixed end"}
              </p>
              {percent != null && (
                <>
                  <Bar value={percent} label={`Progress of ${enrollment.name}`} className="mt-2" />
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    <SettledNumber value={percent} />%
                    {enrollment.lessons_skipped > 0 && ` · ${enrollment.lessons_skipped} skipped`}
                    {enrollment.lessons_excused > 0 && ` · ${enrollment.lessons_excused} excused`}
                  </p>
                </>
              )}
            </Stat>
            <Stat label="Time logged">
              <p className={STAT}>{formatMinutes(enrollment.minutes_logged)}</p>
              {creditProgress(enrollment) && (
                <p className="text-xs text-muted-foreground">{creditProgress(enrollment)}</p>
              )}
            </Stat>
            <Stat label="Grade">
              <p className={STAT}>
                {enrollment.grade_percentage == null ? (
                  "No scored work"
                ) : (
                  <>
                    {enrollment.grade_letter && `${enrollment.grade_letter} · `}
                    <SettledNumber value={enrollment.grade_percentage} />%
                  </>
                )}
              </p>
            </Stat>
            <Stat label="Assignments">
              <p className={STAT}>
                {done} of {own.length} done
              </p>
            </Stat>
          </div>
          {(nextLesson || projection || target) && (
            <div className="text-muted-foreground">
              {nextLesson && <p className="text-foreground">{nextLesson}</p>}
              {projection && <p>{projection}</p>}
              {target && <p>{target}</p>}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Status</span>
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
          </div>
        </CardContent>
      </Card>

      <Segmented label="Sections" value={shownSection} options={sections} onChange={setSection} />

      {shownSection === "assignments" && (
        <Section
          label="Assignments"
          foot={
            own.length > 0
              ? "Tick an assignment to mark it done, or open it to enter its score. Work without a score, or not graded, never changes the grade."
              : undefined
          }
        >
          {notice?.on === enrollment.id && (
            <p role="status" className="px-4 text-sm text-muted-foreground">
              {notice.text}
            </p>
          )}
          {own.length === 0 ? (
            <Card>
              <CardContent className="text-muted-foreground">No assignments yet.</CardContent>
            </Card>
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
          {unscored.length > 0 && (
            <Button variant="outline" className="self-start" onClick={() => setScoring(true)}>
              Enter scores
            </Button>
          )}
        </Section>
      )}

      {shownSection === "lessons" && (
        <LessonCard
          key={enrollment.id}
          enrollment={enrollment}
          subjects={subjects}
          onChanged={reload}
          onAssignmentAdded={reload}
        />
      )}

      {shownSection === "time" && (
        <Section label="Time">
          {activities?.length === 0 && (
            <Card>
              <CardContent className="text-muted-foreground">No time logged yet.</CardContent>
            </Card>
          )}
          {activities && activities.length > 0 && (
            <Group>
              {activities.map((activity) => (
                <li key={activity.id} className={ROW}>
                  <RowText
                    title={
                      activity.activity_description ??
                      (activity.lesson_number != null
                        ? `Lesson ${activity.lesson_number}`
                        : subjectName)
                    }
                    detail={[formatDate(activity.date), !activity.counted && "Not counted"]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                  {activity.duration_minutes != null && (
                    <span className="shrink-0 text-[15px] text-muted-foreground tabular-nums">
                      {activity.duration_minutes} min
                    </span>
                  )}
                </li>
              ))}
            </Group>
          )}
          <Button className="self-start" onClick={() => setLogging(true)}>
            <Plus />
            Log time
          </Button>
        </Section>
      )}

      {ownNotes.length > 0 && (
        <Section title="Notes" label="Notes">
          <NoteList
            notes={ownNotes}
            subjects={subjects}
            enrollments={current}
            onChanged={reloadNotes}
            withinSubject
          />
        </Section>
      )}
      <div>
        <NoteDialog
          studentId={activeStudent.id}
          subjectId={enrollment.subject_id}
          enrollmentId={enrollment.id}
          subjects={subjects}
          enrollments={current}
          onSaved={reloadNotes}
        />
      </div>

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
    </Screen>
  )
}
