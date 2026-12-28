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
    <li ref={dropRef} className={isOver ? "bg-soft" : ""}>
      <div
        ref={dragRef}
        className={`flex min-h-14 items-center gap-2 py-1 pr-2 pl-2 ${
          isDragging ? "rounded-lg bg-card shadow-md" : ""
        }`}
      >
        <button
          ref={handleRef}
          type="button"
          aria-label={`Drag ${lesson.name}`}
          className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted-foreground/70 hover:bg-muted"
        >
          <GripVertical className="size-4" />
        </button>
        <Checkbox
          aria-label={`${label} completed`}
          checked={done}
          onCheckedChange={onToggle}
          className="size-7 rounded-full data-checked:border-good data-checked:bg-good data-checked:text-white dark:data-checked:bg-good [&_svg]:size-4"
        />
        <button type="button" onClick={onOpen} className="min-h-11 min-w-0 flex-1 pl-1 text-left break-words">
          <span className={`block font-semibold ${done ? "text-muted-foreground" : ""}`}>
            {lesson.number}. {lesson.name}
          </span>
          <span className="block text-[13px] text-muted-foreground">
            {LESSON_STATUS_LABELS[lesson.status]}
            {lesson.completed_date ? ` ${lesson.completed_date}` : ""}
          </span>
        </button>
        <ActionMenu label={`Actions for ${lesson.name}`} actions={actions} />
      </div>
    </li>
  )
}
