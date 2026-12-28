import type { Enrollment } from "@/lib/api"
import { ENROLLMENT_STATUS_LABELS } from "@/lib/enrollments"
import { Label } from "@/components/ui/label"
import { Chips } from "@/components/ui/page"

const NONE = "none"

interface CurriculumSelectProps {
  choices: Enrollment[]
  value: string
  onChange: (enrollmentId: string) => void
  // What choosing none means.
  noneLabel?: string
}

// Optional: left out where the subject has no curriculum.
export function CurriculumSelect({
  choices,
  value,
  onChange,
  noneLabel = "No curriculum",
}: CurriculumSelectProps) {
  if (choices.length === 0) return null
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label>Curriculum</Label>
      <Chips
        label="Curriculum"
        value={value || NONE}
        onChange={(v) => onChange(v === NONE ? "" : v)}
        options={[
          ...choices.map((e) => ({
            value: e.id,
            label:
              e.status === "active"
                ? e.name
                : `${e.name} (${ENROLLMENT_STATUS_LABELS[e.status].toLowerCase()})`,
          })),
          { value: NONE, label: noneLabel },
        ]}
      />
    </div>
  )
}
