import { useEffect, useState } from "react"
import { api, type AssessmentType, type GradeScale } from "@/lib/api"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog"
import { useDialogState } from "@/lib/useDialogState"

interface BandRow {
  letter: string
  min_percentage: string
}

const DEFAULT_ROW: BandRow = { letter: "", min_percentage: "" }

const LETTER_PRESET: BandRow[] = [
  { letter: "A", min_percentage: "90" },
  { letter: "B", min_percentage: "80" },
  { letter: "C", min_percentage: "70" },
  { letter: "D", min_percentage: "60" },
  { letter: "F", min_percentage: "0" },
]

const CATEGORIES: AssessmentType[] = ["assignment", "quiz", "test", "project", "oral", "other"]

function weightsOf(scale?: GradeScale): Record<string, string> {
  return Object.fromEntries(
    (scale?.category_weights ?? []).map((w) => [w.category, String(w.weight_percent)]),
  )
}

function bandsToRows(scale?: GradeScale): BandRow[] {
  if (!scale || scale.bands.length === 0) return [{ ...DEFAULT_ROW }]
  return [...scale.bands]
    .sort((a, b) => b.min_percentage - a.min_percentage)
    .map((b) => ({ letter: b.letter, min_percentage: String(b.min_percentage) }))
}

interface AddGradeScaleDialogProps {
  familyId: string
  onAdded: () => void
  scale?: GradeScale
  trigger?: React.ReactNode
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export function AddGradeScaleDialog({ familyId, onAdded, scale, trigger, open: controlledOpen, onOpenChange }: AddGradeScaleDialogProps) {
  const { open, setOpen, controlled } = useDialogState(controlledOpen, onOpenChange)
  const [name, setName] = useState(scale?.name ?? "")
  const [rows, setRows] = useState<BandRow[]>(() => bandsToRows(scale))
  const [weighted, setWeighted] = useState(scale?.weighted ?? false)
  const [weights, setWeights] = useState(() => weightsOf(scale))
  const [passing, setPassing] = useState(String(scale?.passing_percentage ?? 60))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const weightTotal = CATEGORIES.reduce((sum, c) => sum + Number(weights[c] || 0), 0)

  useEffect(() => {
    if (open) {
      setName(scale?.name ?? "")
      setRows(bandsToRows(scale))
      setWeighted(scale?.weighted ?? false)
      setWeights(weightsOf(scale))
      setPassing(String(scale?.passing_percentage ?? 60))
      setError(null)
    }
  }, [open, scale])

  const complete = rows.filter((r) => r.letter && r.min_percentage !== "")
  const partial = rows.some((r) => Boolean(r.letter) !== (r.min_percentage !== ""))
  // Said under the form while it cannot be saved.
  const missing = !name
    ? "Give the scale a name."
    : partial
      ? "Give each letter its cutoff, or remove the row."
      : complete.length === 0
        ? "Add at least one letter."
        : passing === "" || Number(passing) < 0 || Number(passing) > 100
          ? "Give the passing percentage, from 0 to 100."
          : null
  const untouched = rows.every((r) => !r.letter && !r.min_percentage)

  function updateRow(index: number, field: keyof BandRow, value: string) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, [field]: value } : r)))
  }

  async function handleSave() {
    if (missing) return
    const bands = complete.map((r) => ({
      letter: r.letter,
      min_percentage: Number(r.min_percentage),
    }))
    // Weights entered while weighting is on are kept when it is turned off.
    const category_weights = CATEGORIES.filter((c) => weights[c]).map((c) => ({
      category: c,
      weight_percent: Number(weights[c]),
    }))
    const data = {
      name,
      bands,
      weighted,
      passing_percentage: Number(passing),
      ...(weighted ? { category_weights } : {}),
    }
    setSaving(true)
    setError(null)
    try {
      if (scale) {
        await api.gradeScales.update(scale.id, data)
      } else {
        await api.gradeScales.create({ family_id: familyId, ...data })
        setName("")
        setRows([{ ...DEFAULT_ROW }])
      }
      setOpen(false)
      onAdded()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button size="sm" variant="outline">
              + New Grade Scale
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{scale ? "Edit grade scale" : "New grade scale"}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label>Name</Label>
            <Input
              placeholder="e.g. Standard A-F"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Letter Bands</Label>
            {rows.map((row, i) => (
              <div key={i} className="flex items-center gap-2 pointer-coarse:gap-3">
                <Input
                  maxLength={5}
                  aria-label={`Letter ${i + 1}`}
                  placeholder="A"
                  className="w-16 pointer-coarse:shrink-0"
                  value={row.letter}
                  onChange={(e) => updateRow(i, "letter", e.target.value)}
                />
                <Input
                  type="number"
                  min="0"
                  max="100"
                  aria-label={`Cutoff for ${row.letter || "this letter"}`}
                  placeholder="From %"
                  value={row.min_percentage}
                  onChange={(e) => updateRow(i, "min_percentage", e.target.value)}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${row.letter || `row ${i + 1}`}`}
                  onClick={() => setRows((prev) => prev.filter((_, idx) => idx !== i))}
                >
                  ×
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => setRows((prev) => [...prev, { ...DEFAULT_ROW }])}
            >
              + Add Band
            </Button>
            {untouched && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => setRows(LETTER_PRESET.map((row) => ({ ...row })))}
              >
                Start from A–F
              </Button>
            )}
            <p className="text-xs text-muted-foreground">
              Each letter starts at its percentage. The lowest must start at 0.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="passing">Passing from %</Label>
            <Input
              id="passing"
              type="number"
              min="0"
              max="100"
              className="w-32"
              value={passing}
              onChange={(e) => setPassing(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Finalising a course record proposes its credit from this grade.
            </p>
          </div>
          <div className="flex items-center gap-2 pointer-coarse:min-h-11">
            <Checkbox
              id="weighted"
              checked={weighted}
              onCheckedChange={(checked) => setWeighted(checked === true)}
            />
            <Label htmlFor="weighted">Weight by assignment type</Label>
          </div>
          {weighted && (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-3">
                {CATEGORIES.map((category) => (
                  <label key={category} className="flex flex-col gap-1 text-sm">
                    {category[0].toUpperCase() + category.slice(1)} %
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={weights[category] ?? ""}
                      onChange={(e) =>
                        setWeights((prev) => ({ ...prev, [category]: e.target.value }))
                      }
                    />
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Total {Math.round(weightTotal * 100) / 100}% of 100%. Work of a type left at 0
                does not count toward a grade.
              </p>
            </div>
          )}
          {missing && !untouched && <p className="text-sm text-muted-foreground">{missing}</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || missing !== null}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
