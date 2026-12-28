import { useDragging, useDropTarget } from "@/lib/drag"

interface Choice {
  id: string
  label: string
}

function Target({ id, label }: Choice) {
  const { ref, isOver } = useDropTarget(`curriculum:${id}`, label)
  return (
    <li
      ref={ref}
      className={`flex min-h-11 items-center rounded-[10px] border-[1.5px] border-dashed border-muted-foreground px-3 text-sm text-muted-foreground ${
        isOver ? "border-primary bg-soft text-primary" : ""
      }`}
    >
      {label}
    </li>
  )
}

// The other curricula, shown while an assignment is being dragged.
export function CurriculumDropTargets({ curricula }: { curricula: Choice[] }) {
  if (!useDragging() || curricula.length === 0) return null
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-card p-4">
      <p className="text-sm font-medium">Move to</p>
      <ul aria-label="Move to" className="flex flex-col gap-2">
        {curricula.map((c) => (
          <Target key={c.id} id={c.id} label={c.label} />
        ))}
      </ul>
    </div>
  )
}
