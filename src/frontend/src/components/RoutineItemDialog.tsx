import { useEffect, useState } from "react"
import { api, type RoutineItem, type Subject } from "@/lib/api"
import { useCurriculumChoice } from "@/lib/useCurriculumChoice"
import { SCHOOL_WEEK, WEEKDAYS } from "@/lib/weekdays"
import { CurriculumSelect } from "@/components/CurriculumSelect"
import { DurationInput } from "@/components/DurationInput"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface RoutineItemDialogProps {
  studentId: string
  familyId: string
  // Edited when given; otherwise a new item is added.
  item?: RoutineItem
  onSaved: () => void
  onClose: () => void
}

// Mounted while open, so that it starts from the saved values.
export function RoutineItemDialog({
  studentId,
  familyId,
  item,
  onSaved,
  onClose,
}: RoutineItemDialogProps) {
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [subjectId, setSubjectId] = useState(item?.subject_id ?? "")
  const [activity, setActivity] = useState(item?.activity_description ?? "")
  const [duration, setDuration] = useState(item?.duration_minutes?.toString() ?? "")
  const [startTime, setStartTime] = useState(item?.start_time?.slice(0, 5) ?? "")
  const [weekdays, setWeekdays] = useState(item?.weekdays ?? SCHOOL_WEEK)
  const [enrollmentId, setEnrollmentId] = useState(item?.enrollment_id ?? "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { choices } = useCurriculumChoice(studentId, subjectId, true, false)

  useEffect(() => {
    api.subjects.list(familyId).then(setSubjects)
  }, [familyId])

  function toggleDay(day: number) {
    setWeekdays((days) =>
      days.includes(day) ? days.filter((d) => d !== day) : [...days, day],
    )
  }

  async function save() {
    setSaving(true)
    setError(null)
    const data = {
      subject_id: subjectId,
      enrollment_id: enrollmentId || null,
      activity_description: activity || null,
      duration_minutes: Number(duration) || null,
      start_time: startTime || null,
      weekdays,
    }
    try {
      if (item) await api.routine.update(item.id, data)
      else await api.routine.create(studentId, data)
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{item ? "Edit Routine Item" : "Add to Routine"}</DialogTitle>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="routine-subject">Subject</Label>
            <Select
              value={subjectId}
              onValueChange={(value) => {
                setSubjectId(value)
                setEnrollmentId("")
              }}
            >
              <SelectTrigger id="routine-subject">
                <SelectValue placeholder="Select a subject" />
              </SelectTrigger>
              <SelectContent>
                {subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <CurriculumSelect
            choices={choices.filter((e) => e.status === "active" || e.id === enrollmentId)}
            value={enrollmentId}
            onChange={setEnrollmentId}
            noneLabel="Most recently used"
          />

          <div className="flex flex-col gap-2">
            <Label htmlFor="routine-activity">Activity (optional)</Label>
            <Input
              id="routine-activity"
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Usual time spent (optional)</Label>
            <DurationInput valueMinutes={duration} onChange={setDuration} idPrefix="routine" />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="routine-start">Start time (optional)</Label>
            <Input
              id="routine-start"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Days of the week</legend>
            <div className="flex flex-wrap gap-x-4">
              {WEEKDAYS.map((day) => (
                <label key={day.value} className="flex min-h-11 items-center gap-1.5 text-sm">
                  <Checkbox
                    checked={weekdays.includes(day.value)}
                    onCheckedChange={() => toggleDay(day.value)}
                  />
                  {day.label}
                </label>
              ))}
            </div>
          </fieldset>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!subjectId || weekdays.length === 0 || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
