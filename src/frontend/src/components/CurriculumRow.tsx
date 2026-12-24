import { Link } from "react-router-dom"
import type { Enrollment } from "@/lib/api"
import { gradeText, nextLessonText, reviewAction, timeLogged } from "@/lib/enrollments"
import { ActionMenu } from "@/components/ActionMenu"
import { CurriculumProgress } from "@/components/CurriculumProgress"

interface CurriculumRowProps {
  enrollment: Enrollment
  // Said ahead of the other details, where the grouping does not already say it.
  details?: (string | undefined)[]
  toDo: number
  onReview: () => void
  onRemove: () => void
}

export function CurriculumRow({
  enrollment,
  details = [],
  toDo,
  onReview,
  onRemove,
}: CurriculumRowProps) {
  const page = `/academics/${enrollment.id}`
  return (
    <li className="flex items-center gap-2">
      <Link
        to={page}
        className="flex min-h-11 min-w-0 flex-1 flex-col gap-1 rounded-md px-1 py-2 break-words hover:bg-muted"
      >
        <span className="font-medium">{enrollment.name}</span>
        <CurriculumProgress enrollment={enrollment} />
        <span className="text-xs text-muted-foreground">
          {[
            ...details,
            nextLessonText(enrollment),
            timeLogged(enrollment),
            gradeText(enrollment),
            toDo > 0 ? `${toDo} to do` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </Link>
      <ActionMenu
        label={`Actions for ${enrollment.name}`}
        actions={[
          ...reviewAction(enrollment, onReview),
          { label: "Remove", onSelect: onRemove, destructive: true },
        ]}
      />
    </li>
  )
}
