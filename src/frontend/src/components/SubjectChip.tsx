import { X } from "lucide-react"
import { useDragSource } from "@/lib/drag"
import { cn } from "@/lib/utils"

interface SubjectChipProps {
  // Names the chip among the drag sources, as a subject shows once in the list of
  // subjects and again under each requirement it is mapped to.
  dragId: string
  name: string
  onRemove?: () => void
  removeLabel?: string
}

// A subject that can be dragged onto a requirement.
export function SubjectChip({ dragId, name, onRemove, removeLabel }: SubjectChipProps) {
  const { ref, isDragging } = useDragSource(dragId, name)
  return (
    <span className="inline-flex items-center gap-1">
      <button
        ref={ref}
        type="button"
        className={cn(
          "flex min-h-9 cursor-grab select-none items-center rounded-full border bg-secondary px-3 text-sm font-medium text-secondary-foreground [-webkit-touch-callout:none] pointer-coarse:min-h-11",
          isDragging && "cursor-grabbing shadow-lg",
        )}
      >
        {name}
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={removeLabel}
          className="flex size-9 items-center justify-center rounded-full text-muted-foreground hover:bg-muted pointer-coarse:size-11"
          onClick={onRemove}
        >
          <X className="size-4" />
        </button>
      )}
    </span>
  )
}
