import { useSyncExternalStore } from "react"

// Whether something could not be read from the server since the screen was opened. Reads
// have no form of their own to report a failure in, so it is told once for the screen.

let failed = false
const listeners = new Set<() => void>()

function set(value: boolean) {
  if (failed === value) return
  failed = value
  listeners.forEach((listener) => listener())
}

export const reportLoadError = () => set(true)
export const clearLoadError = () => set(false)

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

export function useLoadError(): boolean {
  return useSyncExternalStore(subscribe, () => failed)
}
