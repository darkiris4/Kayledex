import { type ComponentProps } from "react"
import { GripVertical } from "lucide-react"
import type { Lesson } from "@/lib/api"
import { useDragSource, useDropTarget } from "@/lib/drag"
import { LESSON_STATUS_LABELS } from "@/lib/enrollments"
import { Checkbox } from "@/components/ui/checkbox"
import { ActionMenu } from "@/components/ActionMenu"

interface LessonRowProps {
  lesson: Lesson
  onToggle: () => void
  onOpen: () => void
  actions: ComponentProps<typeof ActionMenu>["actions"]
}

// A lesson in the list: dragged by its grip onto another lesson to take that place.
export function LessonRow({ lesson, onToggle, onOpen, actions }: LessonRowProps) {
  const label = `Lesson ${lesson.number}`
  const {
    ref: dragRef,
    handleRef,
    isDragging,
  } = useDragSource(`lesson:${lesson.number}`, lesson.name)
  const { ref: dropRef, isOver } = useDropTarget(`place:${lesson.number}`, label.toLowerCase())
  const done = lesson.status === "completed" || lesson.status === "mastered"
  return (
    <li ref={dropRef} className={isOver ? "rounded-md bg-muted" : ""}>
      <div
        ref={dragRef}
        className={`flex items-center gap-2 pointer-coarse:gap-3 text-sm ${
          isDragging ? "rounded-md bg-card shadow-md" : ""
        }`}
      >
        <button
          ref={handleRef}
          type="button"
          aria-label={`Drag ${lesson.name}`}
          className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:size-11"
        >
          <GripVertical className="size-4" />
        </button>
        <Checkbox
          aria-label={`${label} completed`}
          checked={done}
          onCheckedChange={onToggle}
        />
        <button
          type="button"
          onClick={onOpen}
          className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-2 rounded-md px-1 text-left hover:bg-muted"
        >
          <span className={done ? "text-muted-foreground line-through" : ""}>
            {lesson.number}. {lesson.name}
          </span>
          {lesson.status !== "not_started" && (
            <span className="text-xs text-muted-foreground">
              ({LESSON_STATUS_LABELS[lesson.status].toLowerCase()}
              {lesson.completed_date ? ` ${lesson.completed_date}` : ""})
            </span>
          )}
        </button>
        <ActionMenu label={`Actions for ${lesson.name}`} actions={actions} />
      </div>
    </li>
  )
}
