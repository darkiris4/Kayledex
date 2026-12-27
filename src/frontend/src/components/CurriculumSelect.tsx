import type { Enrollment } from "@/lib/api"
import { ENROLLMENT_STATUS_LABELS } from "@/lib/enrollments"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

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
    <div className="flex flex-col gap-2">
      <Label>Curriculum</Label>
      <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
        <SelectTrigger aria-label="Curriculum" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{noneLabel}</SelectItem>
          {choices.map((e) => (
            <SelectItem key={e.id} value={e.id}>
              {e.name}
              {e.status !== "active"
                ? ` (${ENROLLMENT_STATUS_LABELS[e.status].toLowerCase()})`
                : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
