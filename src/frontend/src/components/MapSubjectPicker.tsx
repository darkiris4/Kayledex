import { useState } from "react"
import type { Subject } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface MapSubjectPickerProps {
  subjects: Subject[]
  onMap: (subjectId: string) => Promise<void>
}

export function MapSubjectPicker({ subjects, onMap }: MapSubjectPickerProps) {
  const [subjectId, setSubjectId] = useState("")
  const [saving, setSaving] = useState(false)

  async function handleMap() {
    if (!subjectId) return
    setSaving(true)
    try {
      await onMap(subjectId)
      setSubjectId("")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Select value={subjectId} onValueChange={setSubjectId}>
        <SelectTrigger size="sm" className="h-8 w-[160px] pointer-coarse:h-11">
          <SelectValue placeholder="Map a subject…" />
        </SelectTrigger>
        <SelectContent>
          {subjects.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" disabled={!subjectId || saving} onClick={handleMap}>
        Map
      </Button>
    </div>
  )
}
