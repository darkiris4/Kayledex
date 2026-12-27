import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

interface LessonListInputProps {
  value: string
  onChange: (value: string) => void
}

// A lesson list typed or pasted as one name per line, or as CSV with a header row. A
// chosen file replaces the text, so that it can be checked before saving.
export function LessonListInput({ value, onChange }: LessonListInputProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-muted-foreground">
        In an exported list, keep each lesson's key: it tells a moved or renamed lesson from
        a new one. Leave it empty for a new lesson.
      </p>
      <Textarea
        aria-label="Lesson list"
        rows={6}
        className="max-h-48 font-mono text-xs"
        placeholder={"One lesson per line, or CSV:\nnumber,unit,name,description,estimated_minutes,assignments,key"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <Input
        type="file"
        aria-label="Import CSV"
        accept=".csv,text/csv,text/plain"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) onChange(await file.text())
        }}
      />
    </div>
  )
}
