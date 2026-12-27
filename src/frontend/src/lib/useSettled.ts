import { useEffect, useRef, useState } from "react"

// A critically damped spring, which closes on the new value without passing it.
const RATE = 18
const DURATION_MS = 450

// Follows a number, moving to each new value over a short spring so that it is seen to
// change. The first value shows at once, as does every value under reduced motion.
export function useSettled(target: number): number {
  const [shown, setShown] = useState(target)
  const from = useRef(target)

  useEffect(() => {
    const start = from.current
    if (start === target) return
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    let frame = 0
    let began: number | undefined
    const step = (now: number) => {
      began ??= now
      const t = (now - began) / 1000
      const left = (1 + RATE * t) * Math.exp(-RATE * t)
      const value =
        still || t * 1000 >= DURATION_MS ? target : target + (start - target) * left
      from.current = value
      setShown(value)
      if (value !== target) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target])

  return shown
}
