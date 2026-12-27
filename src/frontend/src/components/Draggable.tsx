import { type ReactNode } from "react"
import { GripVertical } from "lucide-react"
import { useDragSource } from "@/lib/drag"

interface DraggableProps {
  dragId: string
  // Names what is dragged.
  label: string
  children: ReactNode
  className?: string
}

// Content that is dragged by the grip before it.
export function Draggable({ dragId, label, children, className }: DraggableProps) {
  const { ref, handleRef, isDragging } = useDragSource(dragId, label)
  return (
    <span
      ref={ref}
      className={`flex min-w-0 items-center gap-1 ${isDragging ? "rounded-md bg-card shadow-md" : ""} ${className ?? ""}`}
    >
      <button
        ref={handleRef}
        type="button"
        aria-label={`Drag ${label}`}
        className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:size-11"
      >
        <GripVertical className="size-4" />
      </button>
      <span className="min-w-0 flex-1">{children}</span>
    </span>
  )
}
