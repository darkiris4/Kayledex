import { type ReactNode } from "react"
import { useDropTarget } from "@/lib/drag"
import { cn } from "@/lib/utils"
import type { ComplianceRequirementResult } from "@/lib/api"

function RequirementMark({ satisfied }: { satisfied: boolean | null }) {
  const label = satisfied === null ? "Not evaluated" : satisfied ? "Satisfied" : "Not satisfied"
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={satisfied ? "text-emerald-600" : "text-muted-foreground"}
    >
      {satisfied === null ? "–" : satisfied ? "✓" : "○"}
    </span>
  )
}

interface RequirementRowProps {
  result: ComplianceRequirementResult
  // The mapped subjects and the control that maps another. Only a requirement for a
  // subject has them, and only such a requirement takes a drop.
  children?: ReactNode
}

export function RequirementRow({ result, children }: RequirementRowProps) {
  const takesSubjects = result.type === "required_subject"
  const { ref, isOver } = useDropTarget(
    `requirement:${result.requirement_id}`,
    result.label,
    !takesSubjects,
  )
  return (
    <li
      ref={ref}
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-transparent p-2",
        isOver && "border-primary bg-primary/10",
      )}
    >
      <span className="flex items-center gap-2">
        <RequirementMark satisfied={result.satisfied} />
        <span>
          {result.label}
          <span className="ml-2 text-xs text-muted-foreground">{result.detail}</span>
        </span>
      </span>
      {children && <div className="flex flex-wrap items-center gap-2 pl-5">{children}</div>}
    </li>
  )
}
