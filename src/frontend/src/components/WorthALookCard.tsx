import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { ChevronRight } from "lucide-react"
import { api, type Assessment, type Enrollment } from "@/lib/api"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

const SHOWN = 5

const ROW =
  "flex min-h-12 w-full items-center gap-2 rounded-md px-1 py-1 text-left hover:bg-muted"

interface WorthALookCardProps {
  studentId: string
  enrollments: Enrollment[]
  // Read again whenever this changes.
  reloadKey: unknown
  onReview: (enrollment: Enrollment) => void
}

function Entry({ title, detail }: { title: string; detail: string }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium break-words">{title}</span>
        <span className="text-xs break-words text-muted-foreground">{detail}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </>
  )
}

// What is waiting on the family in the curricula under way: finished lessons to review,
// work to do and work without its score. Nothing is shown when there is none.
export function WorthALookCard({
  studentId,
  enrollments,
  reloadKey,
  onReview,
}: WorthALookCardProps) {
  const [assignments, setAssignments] = useState<Assessment[]>([])
  const [all, setAll] = useState(false)

  useEffect(() => {
    api.assessments.list(studentId).then(setAssignments)
  }, [studentId, reloadKey])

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

  if (finished.length === 0 && waiting.length === 0) return null

  const shown = all ? waiting : waiting.slice(0, SHOWN)

  return (
    <Card role="region" aria-label="Worth a look">
      <CardHeader>
        <CardTitle>Worth a look</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col divide-y">
          {finished.map((e) => (
            <li key={e.id}>
              <button type="button" className={ROW} onClick={() => onReview(e)}>
                <Entry title={e.name} detail="All lessons done: review it" />
              </button>
            </li>
          ))}
          {shown.map((a) => (
            <li key={a.id}>
              <Link to={`/academics/${a.enrollment_id}`} className={ROW}>
                <Entry
                  title={a.name}
                  detail={`${a.status === "todo" ? "To do" : "Needs a score"} · ${
                    active.get(a.enrollment_id)!.name
                  }`}
                />
              </Link>
            </li>
          ))}
        </ul>
        {waiting.length > shown.length && (
          <button
            type="button"
            className="min-h-11 text-sm text-muted-foreground underline"
            onClick={() => setAll(true)}
          >
            Show {waiting.length - shown.length} more
          </button>
        )}
      </CardContent>
    </Card>
  )
}
