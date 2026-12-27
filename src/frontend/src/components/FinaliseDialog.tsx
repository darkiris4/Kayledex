import { useEffect, useState } from "react"
import { api, type CourseLevel, type CourseRecord, type FinaliseProposal } from "@/lib/api"
import { formatMinutes } from "@/lib/format"
import { LEVEL_LABELS, passes } from "@/lib/records"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

interface FinaliseDialogProps {
  record: CourseRecord
  onSaved: () => void
  onClose: () => void
}

// Freezes a course record's grade, hours and credit as a new version.
export function FinaliseDialog({ record, onSaved, onClose }: FinaliseDialogProps) {
  const [proposal, setProposal] = useState<FinaliseProposal | null>(null)
  const [credit, setCredit] = useState("")
  const [grade, setGrade] = useState("")
  // Null follows the proposal.
  const [award, setAward] = useState<boolean | null>(null)
  const [level, setLevel] = useState<CourseLevel | "standard">("standard")
  const [highSchool, setHighSchool] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.courseRecords
      .proposal(record.id)
      .then((loaded) => {
        setProposal(loaded)
        const previous = loaded.previous
        setCredit(previous?.credit != null ? String(previous.credit) : "")
        const typed = previous?.grade_text
        setGrade(typed && typed !== "Completed" ? typed : "")
        setLevel(previous?.level ?? "standard")
        setHighSchool(previous?.high_school_credit ?? false)
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load"))
  }, [record.id])

  const scored = proposal?.grade_percentage != null
  const proposed = proposal ? passes(proposal, grade) : true
  const invalid = credit !== "" && !(Number(credit) > 0 && Number(credit) <= 20)

  async function save() {
    setSaving(true)
    setError(null)
    try {
      await api.courseRecords.finalise(record.id, {
        credit: credit === "" ? null : Number(credit),
        award,
        grade: scored ? null : grade.trim() || null,
        level: level === "standard" ? null : level,
        high_school_credit: proposal?.before_high_school === true && highSchool,
      })
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug break-words">
            Finalise: {record.title}
          </DialogTitle>
        </DialogHeader>

        {proposal && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              The official record keeps the grade, hours and credit as they are now. It does not
              change until it is finalised again.
            </p>
            <ul className="text-sm">
              <li>Completed {proposal.completion_date}</li>
              <li>{formatMinutes(proposal.minutes_logged)} logged</li>
              {scored && (
                <li>
                  Grade {proposal.grade_percentage}%
                  {proposal.grade_letter ? ` (${proposal.grade_letter})` : ""}
                </li>
              )}
            </ul>
            {!scored && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="finalise-grade">Grade (optional)</Label>
                <Input
                  id="finalise-grade"
                  maxLength={20}
                  placeholder="Completed"
                  value={grade}
                  onChange={(e) => setGrade(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  No work is scored. Left blank, the record reads "Completed".
                </p>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="finalise-credit">Credit (optional)</Label>
              <Input
                id="finalise-credit"
                type="number"
                min="0"
                max="20"
                step="0.25"
                placeholder="No credit"
                className="w-32"
                value={credit}
                onChange={(e) => setCredit(e.target.value)}
              />
            </div>
            {credit !== "" && !invalid && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 pointer-coarse:min-h-11">
                  <Checkbox
                    id="finalise-award"
                    checked={award ?? proposed}
                    onCheckedChange={(checked) => setAward(checked === true)}
                  />
                  <Label htmlFor="finalise-award">Credit earned</Label>
                </div>
                <p className="text-xs text-muted-foreground">
                  Proposed from a passing grade of {proposal.passing_percentage}% or more.
                </p>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label>Level</Label>
              <Select
                value={level}
                onValueChange={(value) => setLevel(value as CourseLevel | "standard")}
              >
                <SelectTrigger aria-label="Level" className="w-[200px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">Standard</SelectItem>
                  {Object.entries(LEVEL_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {proposal.before_high_school && (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 pointer-coarse:min-h-11">
                  <Checkbox
                    id="finalise-high-school"
                    checked={highSchool}
                    onCheckedChange={(checked) => setHighSchool(checked === true)}
                  />
                  <Label htmlFor="finalise-high-school">Count as a high school course</Label>
                </div>
                <p className="text-xs text-muted-foreground">
                  Courses below ninth grade are otherwise left off the transcript.
                </p>
              </div>
            )}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!proposal || saving || invalid}>
            {saving ? "Saving…" : "Finalise"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
