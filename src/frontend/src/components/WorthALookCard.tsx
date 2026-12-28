import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { api, type Assessment, type ComplianceReport, type Enrollment, type Subject } from "@/lib/api"
import { formatDate, toDateString } from "@/lib/dates"
import { TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Chevron, Group, ROW, RowText, Section, SubjectTile } from "@/components/ui/page"

const SHOWN = 5

interface WorthALookCardProps {
  studentId: string
  familyId: string
  enrollments: Enrollment[]
  // Read again whenever this changes.
  reloadKey: unknown
  onReview: (enrollment: Enrollment) => void
}

const ENTRY = `${ROW} hover:bg-muted`

function Entry({ title, detail, subject }: { title: string; detail: string; subject?: Subject }) {
  return (
    <>
      <SubjectTile name={subject?.name ?? title} color={subject?.color} />
      <RowText title={title} detail={detail} />
      <Chevron />
    </>
  )
}

// What is waiting on the family: state requirements without a subject, finished and
// skipped lessons, work to do and work without its score. Nothing is shown when there
// is none.
export function WorthALookCard({
  studentId,
  familyId,
  enrollments,
  reloadKey,
  onReview,
}: WorthALookCardProps) {
  const [assignments, setAssignments] = useState<Assessment[]>([])
  const [all, setAll] = useState(false)
  const [subjects, setSubjects] = useState<Subject[]>([])

  useEffect(() => {
    api.subjects.list(familyId).then(setSubjects)
  }, [familyId])

  useEffect(() => {
    api.assessments.list(studentId).then(setAssignments)
  }, [studentId, reloadKey])

  const [report, setReport] = useState<ComplianceReport | null>(null)

  useEffect(() => {
    let current = true
    const today = toDateString(new Date())
    api.schoolYears
      .list(studentId)
      .then((years) => {
        const year = years.find((y) => y.start_date <= today && y.end_date >= today)
        return year?.compliance_profile_id ? api.compliance.getReport(year.id) : null
      })
      .then((result) => current && setReport(result))
      // The rest of the list stands without the requirements.
      .catch(() => current && setReport(null))
    return () => {
      current = false
    }
  }, [studentId, reloadKey])

  const missing =
    report?.results.filter((r) => r.type === "required_subject" && r.satisfied === false) ?? []

  const active = new Map(
    enrollments
      .filter((e) => e.status === "active" && e.student_id === studentId)
      .map((e) => [e.id, e]),
  )
  const finished = [...active.values()].filter(
    (e) => e.review_due || (e.tracking === "lessons" && e.completion_percentage === 100),
  )
  const unscored = (a: Assessment) =>
    a.status === "done" && a.points_possible !== null && a.points_earned === null
  const waiting = assignments.filter(
    (a) => active.has(a.enrollment_id) && (a.status === "todo" || unscored(a)),
  )

  const skipped = [...active.values()].filter((e) => e.lessons_skipped > 0)

  if (finished.length + skipped.length + waiting.length + missing.length === 0) return null

  const shown = all ? waiting : waiting.slice(0, SHOWN)

  const subjectOf = (e: Enrollment) => subjects.find((s) => s.id === e.subject_id)

  return (
    <Section title="Worth a look" label="Worth a look">
      <Group>
        {missing.length > 0 && (
          <li>
            <Link to="/compliance" className={ENTRY}>
              <span
                aria-hidden
                className="flex size-8.5 shrink-0 items-center justify-center rounded-[10px] bg-warn text-white"
              >
                <TriangleAlert className="size-4" />
              </span>
              <RowText
                title={
                  missing.length === 1
                    ? `1 ${report!.profile?.name} requirement needs a subject`
                    : `${missing.length} ${report!.profile?.name} requirements need a subject`
                }
                detail={missing.map((r) => r.label).join(", ")}
              />
              <Chevron />
            </Link>
          </li>
        )}
        {finished.map((e) => (
          <li key={e.id}>
            <button type="button" className={ENTRY} onClick={() => onReview(e)}>
              <Entry title={e.name} detail="All lessons done: review it" subject={subjectOf(e)} />
            </button>
          </li>
        ))}
        {skipped.map((e) => (
          <li key={`skipped-${e.id}`}>
            <Link to={`/academics/${e.id}?show=lessons`} className={ENTRY}>
              <Entry
                title={`${e.lessons_skipped} skipped ${e.lessons_skipped === 1 ? "lesson" : "lessons"} in ${e.name}`}
                detail="Skipped lessons stay outstanding"
                subject={subjectOf(e)}
              />
            </Link>
          </li>
        ))}
        {shown.map((a) => (
          <li key={a.id}>
            <Link to={`/academics/${a.enrollment_id}`} className={ENTRY}>
              <Entry
                title={a.name}
                detail={[
                  a.status === "todo" ? "To do" : "Needs a score",
                  active.get(a.enrollment_id)!.name,
                  a.status === "todo" && a.date && `Due ${formatDate(a.date)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                subject={subjectOf(active.get(a.enrollment_id)!)}
              />
            </Link>
          </li>
        ))}
      </Group>
      {waiting.length > shown.length && (
        <Button variant="outline" className="self-start" onClick={() => setAll(true)}>
          Show {waiting.length - shown.length} more
        </Button>
      )}
    </Section>
  )
}
