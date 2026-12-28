import { type ReactNode, useState } from "react"
import { Check, Minus, TriangleAlert } from "lucide-react"
import { Pill } from "@/components/ui/page"
import { useDropTarget } from "@/lib/drag"
import { cn } from "@/lib/utils"
import type { ComplianceRequirementResult } from "@/lib/api"

function RequirementMark({ satisfied }: { satisfied: boolean | null }) {
  const label = satisfied === null ? "Not evaluated" : satisfied ? "Satisfied" : "Not satisfied"
  const Icon = satisfied === null ? Minus : satisfied ? Check : TriangleAlert
  return (
    <span role="img" aria-label={label} title={label} className={satisfied ? "text-good" : "text-foreground"}>
      <Icon className="size-5.5" strokeWidth={1.8} />
    </span>
  )
}

interface RequirementRowProps {
  result: ComplianceRequirementResult
  // Names of the mapped subjects, listed under the requirement while its row is closed.
  mapped?: string[]
  // The mapped subjects and the control that maps another. Only a requirement for a
  // subject has them, and only such a requirement takes a drop. With subjects mapped
  // they stay out of sight until the row is opened.
  children?: ReactNode
  // Shown beside a requirement that has no subject yet.
  picker?: ReactNode
}

export function RequirementRow({ result, mapped = [], children, picker }: RequirementRowProps) {
  const [open, setOpen] = useState(false)
  const takesSubjects = result.type === "required_subject"
  const opens = takesSubjects && mapped.length > 0
  const { ref, isOver } = useDropTarget(
    `requirement:${result.requirement_id}`,
    result.label,
    !takesSubjects,
  )
  // "Documented" is said by the pill; any other state is spelled out, except that no
  // subject is mapped, which the empty drop box already shows.
  const detail = [
    mapped.join(", "),
    result.detail === "Documented" || (takesSubjects && mapped.length === 0) ? "" : result.detail,
  ]
    .filter(Boolean)
    .join(" · ")
  const summary = (
    <>
      <span className="min-w-0 flex-1 basis-32 break-words">
        <span className="block font-semibold">{result.label}</span>
        {detail && <span className="block text-[13px] text-muted-foreground">{detail}</span>}
        {takesSubjects && mapped.length === 0 && <span className="sr-only">{result.detail}</span>}
      </span>
      {result.satisfied && <Pill tone="good">Documented</Pill>}
    </>
  )
  return (
    <li ref={ref} className={cn("flex items-start gap-3 px-4 py-2", isOver && "bg-soft")}>
      <span className="flex min-h-11 items-center">
        <RequirementMark satisfied={result.satisfied} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {opens ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`Subjects for ${result.label}`}
            className="flex min-h-11 w-full items-center gap-3 text-left"
            onClick={() => setOpen(!open)}
          >
            {summary}
          </button>
        ) : (
          <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
            {summary}
            {picker}
          </div>
        )}
        {opens && open && <div className="flex flex-wrap items-center gap-2 pb-1">{children}</div>}
      </div>
    </li>
  )
}
