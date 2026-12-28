import { X } from "lucide-react"
import { useDragSource } from "@/lib/drag"
import { cn } from "@/lib/utils"

interface SubjectChipProps {
  // Names the chip among the drag sources, as a subject shows once in the list of
  // subjects and again under each requirement it is mapped to.
  dragId: string
  name: string
  color: string
  onRemove?: () => void
  removeLabel?: string
}

// A subject that can be dragged onto a requirement.
export function SubjectChip({ dragId, name, color, onRemove, removeLabel }: SubjectChipProps) {
  const { ref, isDragging } = useDragSource(dragId, name)
  return (
    <span className="inline-flex items-center gap-1">
      <button
        ref={ref}
        type="button"
        className={cn(
          "flex min-h-11 cursor-grab select-none items-center gap-2 rounded-full bg-muted px-3.5 text-[14.5px] font-semibold [-webkit-touch-callout:none]",
          isDragging && "cursor-grabbing shadow-lg",
        )}
      >
        <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: color }} />
        {name}
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={removeLabel}
          className="flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          onClick={onRemove}
        >
          <X className="size-4" />
        </button>
      )}
    </span>
  )
}
