import { useState } from "react"
import { api, type ReportingPeriod, type Student } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const EVERYONE = "all"

export function ReportingPeriodDialog({
  familyId,
  students,
  period,
  onSaved,
  onClose,
}: {
  familyId: string
  students: Student[]
  period?: ReportingPeriod
  onSaved: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(period?.name ?? "")
  const [start, setStart] = useState(period?.start_date ?? "")
  const [end, setEnd] = useState(period?.end_date ?? "")
  const [studentId, setStudentId] = useState(period?.student_id ?? EVERYONE)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const backwards = Boolean(start && end && end < start)

  async function save() {
    setSaving(true)
    setError(null)
    const data = {
      name,
      start_date: start,
      end_date: end,
      student_id: studentId === EVERYONE ? null : studentId,
    }
    try {
      if (period) await api.reportingPeriods.update(period.id, data)
      else await api.reportingPeriods.create(familyId, data)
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
          <DialogTitle>{period ? "Edit reporting period" : "New reporting period"}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="period-name">Name</Label>
            <Input
              id="period-name"
              maxLength={100}
              placeholder="e.g. Fall term"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="period-start">Starts</Label>
              <Input
                id="period-start"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="period-end">Ends</Label>
              <Input
                id="period-end"
                type="date"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label>For</Label>
            <Select value={studentId} onValueChange={setStudentId}>
              <SelectTrigger aria-label="For">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={EVERYONE}>All students</SelectItem>
                {students.map((student) => (
                  <SelectItem key={student.id} value={student.id}>
                    {student.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {backwards && (
            <p className="text-sm text-muted-foreground">
              The period has to end on or after the day it starts.
            </p>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || !name.trim() || !start || !end || backwards}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
