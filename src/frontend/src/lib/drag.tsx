// Drag and drop. This is the only module that imports the drag library, so that it can be
// replaced here. Every drag offered through it also needs a way to do the same without
// dragging.
import { type ReactNode } from "react"
import { Accessibility, Feedback } from "@dnd-kit/dom"
import {
  DragDropProvider,
  useDraggable,
  useDragOperation,
  useDroppable,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/react"

type Named = { label?: unknown } | null | undefined

// Screen readers are given the names of what moves and where, never the ids.
function nameOf(entity: { data?: Named } | null | undefined): string {
  return String(entity?.data?.label ?? "the item")
}

const INSTRUCTIONS =
  "To pick up, press space or enter. Move between places with the arrow keys, then press " +
  "space or enter to drop, or escape to cancel."

const accessibility = Accessibility.configure({
  screenReaderInstructions: { draggable: INSTRUCTIONS },
  announcements: {
    dragstart: ({ operation: { source } }: DragStartEvent) => (source ? `Picked up ${nameOf(source)}.` : undefined),
    dragover: ({ operation: { source, target } }: DragOverEvent) => {
      if (!source) return
      return target
        ? `${nameOf(source)} is over ${nameOf(target)}.`
        : `${nameOf(source)} is not over a place to drop it.`
    },
    dragend: ({ operation: { source, target }, canceled }: DragEndEvent) => {
      if (!source) return
      if (canceled) return `Cancelled. ${nameOf(source)} stays where it was.`
      return target
        ? `Dropped ${nameOf(source)} on ${nameOf(target)}.`
        : `Dropped ${nameOf(source)}.`
    },
  },
})

type Direction = { x: number; y: number }

function centerOf(element: Element) {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

// The nearest drop target in the direction of an arrow key. A target in line with the
// starting point is preferred to one off to the side, so that a grid is walked along its
// rows and columns.
function nextTarget(targets: Element[], from: { x: number; y: number }, by: Direction) {
  let best: Element | undefined
  let bestScore = Infinity
  for (const element of targets) {
    const box = element.getBoundingClientRect()
    const center = centerOf(element)
    const along = by.x
      ? (center.x - from.x) * Math.sign(by.x)
      : (center.y - from.y) * Math.sign(by.y)
    if (along <= 1) continue
    const [start, end, at] = by.x ? [box.top, box.bottom, from.y] : [box.left, box.right, from.x]
    const aside = Math.max(start - at, at - end, 0)
    const score = along + 2 * aside
    if (score < bestScore) {
      best = element
      bestScore = score
    }
  }
  return best
}

interface DragAreaProps {
  // Called when something is dropped, with a null target when it was dropped anywhere
  // else. A cancelled drag calls nothing.
  onDrop: (sourceId: string, targetId: string | null) => void
  children: ReactNode
}

export function DragArea({ onDrop, children }: DragAreaProps) {
  return (
    <DragDropProvider
      plugins={(defaults) => [
        ...defaults.filter((plugin) => plugin !== Accessibility && plugin !== Feedback),
        accessibility,
        // Without the flight back, which would return a chip to where it came from after
        // the drop has already taken effect.
        Feedback.configure({ dropAnimation: null }),
      ]}
      onDragStart={({ operation }, manager) => {
        // With the keyboard the arrow keys choose the drop target, so it is not worked out
        // from what the dragged item covers.
        if (operation.activatorEvent instanceof KeyboardEvent) manager.collisionObserver.disable()
      }}
      onDragMove={(event, manager) => {
        // An arrow key steps to the next drop target instead of moving a few pixels.
        const { by, nativeEvent, operation } = event
        const { source } = operation
        if (!by || !(nativeEvent instanceof KeyboardEvent) || !source) return
        event.preventDefault()
        const droppables = [...manager.registry.droppables].filter(
          (droppable) => droppable.element && !droppable.disabled && droppable.accepts(source),
        )
        // Measured from the current target, which scrolling may have moved since.
        const current = operation.target?.element
        const from = current ? centerOf(current) : operation.position.current
        const elements = droppables.map((droppable) => droppable.element!)
        const next = nextTarget(elements, from, by)
        if (!next) return
        // To the middle of the screen, clear of the bars along its edges.
        next.scrollIntoView({ block: "center" })
        manager.actions.setDropTarget(droppables[elements.indexOf(next)].id)
        manager.actions.move({ to: centerOf(next) })
      }}
      onDragEnd={({ canceled, operation: { source, target } }, manager) => {
        manager.collisionObserver.enable()
        if (canceled || !source) return
        onDrop(String(source.id), target ? String(target.id) : null)
      }}
    >
      {children}
    </DragDropProvider>
  )
}

// Something that can be picked up. On touch screens it lifts after a press and hold, so
// that swiping over it still scrolls the page.
export function useDragSource(id: string, label: string) {
  // With `handleRef` set on an element, only that element picks the source up.
  const { ref, handleRef, isDragging } = useDraggable({ id, data: { label } })
  return { ref, handleRef, isDragging }
}

// The id of whatever is being dragged within the surrounding area.
export function useDragging(): string | null {
  const { source } = useDragOperation()
  return source ? String(source.id) : null
}

export function useDropTarget(id: string, label: string, disabled = false) {
  const { ref, isDropTarget } = useDroppable({ id, data: { label }, disabled })
  return { ref, isOver: isDropTarget }
}
