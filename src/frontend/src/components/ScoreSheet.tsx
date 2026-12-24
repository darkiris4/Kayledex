import { useState } from "react"
import { api, type Assessment } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"

interface ScoreSheetProps {
  // The assignments still without a score.
  assignments: Assessment[]
  onSaved: () => void
  onClose: () => void
}

// Several scores entered in one list. A row left empty is not changed, and a score marks
// work that was still to do as done. Mounted while open.
export function ScoreSheet({ assignments, onSaved, onClose }: ScoreSheetProps) {
  // The list as it was on opening, so that rows stay put while they are saved.
  const [rows] = useState(assignments)
  const [earned, setEarned] = useState<Record<string, string>>({})
  const [possible, setPossible] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((a) => [a.id, a.points_possible?.toString() ?? ""])),
  )
  const [date, setDate] = useState(toDateString(new Date()))
  const [saved, setSaved] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const entered = rows.filter((a) => earned[a.id] && !saved.has(a.id))
  const anyToDo = rows.some((a) => a.status === "todo")

  async function handleSave() {
    setSaving(true)
    setError(null)
    const done = new Set(saved)
    try {
      for (const a of entered) {
        await api.assessments.update(a.id, {
          points_earned: Number(earned[a.id]),
          points_possible: possible[a.id] ? Number(possible[a.id]) : null,
          ...(a.status === "todo" ? { date } : {}),
        })
        done.add(a.id)
      }
      onClose()
    } catch (err) {
      setSaved(done)
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
      onSaved()
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>Enter Scores</DialogTitle>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          <ul className="flex flex-col divide-y">
            {rows.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1 basis-40 break-words">
                  {a.name}
                  <span className="block text-xs text-muted-foreground">{a.date ?? "To do"}</span>
                </span>
                {saved.has(a.id) ? (
                  <span className="text-muted-foreground">Saved</span>
                ) : (
                  <span className="flex items-center gap-2">
                    <Input
                      type="number"
                      min="0"
                      inputMode="decimal"
                      className="w-20"
                      aria-label={`Points earned for ${a.name}`}
                      value={earned[a.id] ?? ""}
                      onChange={(e) => setEarned({ ...earned, [a.id]: e.target.value })}
                    />
                    <span aria-hidden>/</span>
                    <Input
                      type="number"
                      min="0"
                      inputMode="decimal"
                      className="w-20"
                      aria-label={`Points possible for ${a.name}`}
                      value={possible[a.id] ?? ""}
                      onChange={(e) => setPossible({ ...possible, [a.id]: e.target.value })}
                    />
                  </span>
                )}
              </li>
            ))}
          </ul>
          {anyToDo && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="scores-date">Date done, for work still to do</Label>
              <Input
                id="scores-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={entered.length === 0 || !date || saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
