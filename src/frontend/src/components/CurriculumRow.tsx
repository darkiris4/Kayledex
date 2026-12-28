import { Link } from "react-router-dom"
import type { Enrollment } from "@/lib/api"
import { formatDate } from "@/lib/dates"
import { rowProgress } from "@/lib/enrollments"
import { formatMinutes } from "@/lib/format"
import { gradeName } from "@/lib/gradeLevels"
import { Bar, Chevron, Pill, SubjectTile } from "@/components/ui/page"

interface CurriculumRowProps {
  enrollment: Enrollment
  subject: { name: string; color?: string | null }
  gradeLevel?: string | null
  // Said ahead of the other details, where the grouping does not already say it.
  details?: (string | undefined)[]
  toDo: number
}

// Said in place of progress where there is nothing to count toward.
function withoutEnd({ tracking }: Enrollment) {
  if (tracking === "lessons") return "No lessons yet"
  return tracking === "goal" ? "No goal set" : "No fixed end"
}

// A curriculum of the student: where it stands, its grade where it has one, and a bar
// where there is an end to work toward.
export function CurriculumRow({ enrollment, subject, gradeLevel, details = [], toDo }: CurriculumRowProps) {
  const { percent, text } = rowProgress(enrollment)
  const finished =
    enrollment.status === "completed" && enrollment.completed_date
      ? `Finished ${formatDate(enrollment.completed_date)}`
      : null
  return (
    <li>
      <Link
        to={`/academics/${enrollment.id}`}
        className="grid min-h-14 grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-2 hover:bg-muted"
      >
        <SubjectTile name={subject.name} color={subject.color} />
        <span className="min-w-0 break-words">
          <span className="block font-semibold">
            {enrollment.name}
            {gradeLevel && (
              <span className="ml-2 inline-block rounded-full bg-muted px-2 py-px align-[1px] text-[11.5px] text-muted-foreground">
                {gradeName(gradeLevel)}
              </span>
            )}
          </span>
          <span className="block text-[13px] text-muted-foreground tabular-nums">
            {[
              ...details,
              finished,
              text ?? `${withoutEnd(enrollment)} · ${formatMinutes(enrollment.minutes_logged)}`,
              toDo > 0 ? `${toDo} to do` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <span className="flex items-center gap-1.5">
          {enrollment.grade_percentage != null && (
            <Pill tone="good" className="tabular-nums">
              {[enrollment.grade_letter, `${enrollment.grade_percentage}%`].filter(Boolean).join(" ")}
            </Pill>
          )}
          <Chevron />
        </span>
        {percent != null && (
          <Bar value={percent} label={`Progress of ${enrollment.name}`} className="col-span-2 col-start-2 mt-3 mb-1" />
        )}
      </Link>
    </li>
  )
}
