import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { fromDateString, toDateString } from "@/lib/dates"

// Selecting a run of days: dragging across them, press and hold on a touch screen,
// shift with a click or an arrow key, or tapping the first and last while marking days.
// Every day cell carries its date in `data-date`.

export interface DayRange {
  start: string
  end: string
}

const HOLD_MS = 350
// How far a finger may wander and still be holding rather than scrolling.
const HOLD_TOLERANCE = 8

const ARROW_DAYS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
}

function dateAt(x: number, y: number): string | undefined {
  return document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-date]")?.dataset.date
}

function between(a: string, b: string): DayRange {
  return a <= b ? { start: a, end: b } : { start: b, end: a }
}

export function useRangeSelect(marking: boolean, onOpenDay: (date: string) => void) {
  // The first day chosen and the last, in the order they were chosen.
  const [ends, setEnds] = useState<[string, string] | null>(null)
  // The day a shift-click or shift with an arrow key extends from.
  const anchor = useRef<string | null>(null)
  const swallowClick = useRef(false)
  const stopDrag = useRef<() => void>(undefined)

  useEffect(() => () => stopDrag.current?.(), [])

  function select(from: string, to: string) {
    anchor.current = from
    setEnds([from, to])
  }

  function clear() {
    stopDrag.current?.()
    setEnds(null)
  }

  function onPointerDown(date: string, event: PointerEvent) {
    stopDrag.current?.()
    swallowClick.current = false
    if (event.button !== 0 || !event.isPrimary || event.shiftKey) return

    const { pointerId, clientX, clientY } = event
    let dragging = false
    let last = date
    const begin = () => {
      dragging = true
      select(date, last)
    }
    // A finger has to hold still first, so that a swipe still scrolls the page. While
    // marking days it starts at once, and the grid does not scroll.
    const holds = event.pointerType === "touch" && !marking
    const timer = holds ? window.setTimeout(begin, HOLD_MS) : undefined

    const move = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return
      if (holds && !dragging) {
        if (Math.hypot(e.clientX - clientX, e.clientY - clientY) > HOLD_TOLERANCE) stop()
        return
      }
      const over = dateAt(e.clientX, e.clientY)
      if (!over || over === last) return
      last = over
      if (dragging) setEnds([date, over])
      else begin()
    }
    const up = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return
      stop()
      if (!dragging) return
      // Releasing outside the grid cancels.
      if (dateAt(e.clientX, e.clientY)) swallowClick.current = true
      else setEnds(null)
    }
    const cancel = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== pointerId) return
      stop()
      if (dragging) setEnds(null)
    }
    // Once a hold has started a range, moving the finger must not scroll.
    const holdStill = (e: TouchEvent) => {
      if (dragging) e.preventDefault()
    }
    const stop = () => {
      window.clearTimeout(timer)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", cancel)
      window.removeEventListener("touchmove", holdStill)
      stopDrag.current = undefined
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", cancel)
    window.addEventListener("touchmove", holdStill, { passive: false })
    stopDrag.current = stop
  }

  function onClick(date: string, shiftKey: boolean) {
    if (swallowClick.current) {
      swallowClick.current = false
    } else if (shiftKey && anchor.current) {
      setEnds([anchor.current, date])
    } else if (marking) {
      // The first tap picks a day and the second the other end of the run.
      if (ends && ends[0] === ends[1]) setEnds([ends[0], date])
      else select(date, date)
    } else {
      anchor.current = date
      setEnds(null)
      onOpenDay(date)
    }
  }

  function onKeyDown(date: string, event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && ends) {
      event.preventDefault()
      clear()
      return
    }
    const days = ARROW_DAYS[event.key]
    if (!days) return
    const day = fromDateString(date)
    day.setDate(day.getDate() + days)
    const next = toDateString(day)
    const cell = event.currentTarget.parentElement?.querySelector<HTMLElement>(
      `[data-date="${next}"]`,
    )
    if (!cell) return
    event.preventDefault()
    cell.focus()
    if (!event.shiftKey) return
    select(ends ? ends[0] : date, next)
  }

  const range = ends ? between(...ends) : null
  return {
    range,
    isSelected: (date: string) => !!range && date >= range.start && date <= range.end,
    clear,
    onPointerDown,
    onClick,
    onKeyDown,
  }
}
