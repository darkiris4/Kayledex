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
      className={`flex min-h-11 items-center rounded-md border border-dashed px-3 text-sm ${
        isOver ? "border-primary bg-muted" : ""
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
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">Move to</p>
      <ul aria-label="Move to" className="flex flex-col gap-2">
        {curricula.map((c) => (
          <Target key={c.id} id={c.id} label={c.label} />
        ))}
      </ul>
    </div>
  )
}
