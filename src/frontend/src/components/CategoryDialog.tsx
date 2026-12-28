import { useState } from "react"
import { api, type PlanCategory, type Subject } from "@/lib/api"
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

interface CategoryDialogProps {
  studentId: string
  subjects: Subject[]
  categories: PlanCategory[]
  category?: PlanCategory
  onSaved: () => void
  onClose: () => void
}

export function CategoryDialog({
  studentId,
  subjects,
  categories,
  category,
  onSaved,
  onClose,
}: CategoryDialogProps) {
  const [name, setName] = useState(category?.name ?? "")
  const [credits, setCredits] = useState(category ? String(category.credits) : "")
  const [chosen, setChosen] = useState<string[]>(category?.subject_ids ?? [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valid = name.trim() !== "" && Number(credits) > 0 && Number(credits) <= 50

  // A subject counts in one category.
  const takenBy = (subjectId: string) =>
    categories.find((c) => c.id !== category?.id && c.subject_ids.includes(subjectId))?.name

  async function save() {
    setSaving(true)
    setError(null)
    const data = { name, credits: Number(credits), subject_ids: chosen }
    try {
      if (category) await api.graduationPlan.updateCategory(category.id, data)
      else await api.graduationPlan.addCategory(studentId, data)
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
          <DialogTitle>{category ? "Edit category" : "New category"}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="category-name">Name</Label>
            <Input
              id="category-name"
              maxLength={100}
              placeholder="e.g. English"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="category-credits">Credits required</Label>
            <Input
              id="category-credits"
              type="number"
              min="0"
              max="50"
              step="0.5"
              className="w-32"
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
            />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Subjects that count</legend>
            {subjects.map((subject) => {
              const other = takenBy(subject.id)
              return (
                <div key={subject.id} className="flex items-center gap-2 pointer-coarse:min-h-11">
                  <Checkbox
                    id={`category-subject-${subject.id}`}
                    disabled={Boolean(other)}
                    checked={chosen.includes(subject.id)}
                    onCheckedChange={(checked) =>
                      setChosen((ids) =>
                        checked === true
                          ? [...ids, subject.id]
                          : ids.filter((id) => id !== subject.id),
                      )
                    }
                  />
                  <Label htmlFor={`category-subject-${subject.id}`}>{subject.name}</Label>
                  {other && <span className="text-xs text-muted-foreground">in {other}</span>}
                </div>
              )
            })}
          </fieldset>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || !valid}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
