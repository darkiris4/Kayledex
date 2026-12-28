import { useState } from "react"
import type { Subject } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface MapSubjectPickerProps {
  subjects: Subject[]
  onMap: (subjectId: string) => Promise<void>
  placeholder?: string
}

export function MapSubjectPicker({
  subjects,
  onMap,
  placeholder = "Map a subject…",
}: MapSubjectPickerProps) {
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
        <SelectTrigger size="sm" className="w-44 border-dashed border-muted-foreground bg-transparent text-sm text-muted-foreground">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {subjects.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" className={subjectId ? "" : "hidden"} disabled={saving} onClick={handleMap}>
        Map
      </Button>
    </div>
  )
}
