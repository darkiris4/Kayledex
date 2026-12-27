import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import { ApiError } from "@/lib/api"

// Deleting a single record with undo. The record leaves the screen at once, and the
// request is held for a few seconds, during which it can be cancelled. Nothing is deleted
// on the server until then, so a page that is closed early has to send what it holds.

const HOLD_MS = 6000

interface Entry {
  message: string
  remove: () => Promise<unknown>
  // Set when another record can take the key later, such as a lesson number.
  reusableKey: boolean
  timer?: number
  state: "held" | "sending" | "failed"
  error?: string
}

export interface Notice {
  key: string
  message: string
  failed: boolean
}

const entries = new Map<string, Entry>()
// Deleted records stay hidden from lists loaded before the deletion.
const gone = new Set<string>()
const listeners = new Set<() => void>()
const deletedListeners = new Set<() => void>()
let version = 0
let notices: Notice[] = []
// Where the notices can show, the last of them in front.
let hosts: symbol[] = []

function publish() {
  version += 1
  notices = [...entries]
    .filter(([, entry]) => entry.state !== "sending")
    .map(([key, entry]) => ({
      key,
      message: entry.error ?? entry.message,
      failed: entry.state === "failed",
    }))
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

async function send(key: string) {
  const entry = entries.get(key)
  if (!entry || entry.state !== "held") return
  window.clearTimeout(entry.timer)
  entry.state = "sending"
  publish()
  try {
    await entry.remove().catch((err) => {
      // Already gone, with whatever it belonged to.
      if (!(err instanceof ApiError && err.status === 404)) throw err
    })
    if (!entry.reusableKey) gone.add(key)
    entries.delete(key)
    deletedListeners.forEach((listener) => listener())
  } catch (err) {
    entry.state = "failed"
    entry.error = `Not deleted: ${err instanceof Error ? err.message : "the request failed"}`
  }
  publish()
}

// Carries out a held deletion now, for a change that must not overtake it.
export function deleteNow(key: string) {
  return send(key)
}

export function deleteWithUndo({
  key,
  message,
  remove,
  reusableKey = false,
}: {
  // Names the record among all kinds, as in "note:<id>".
  key: string
  message: string
  remove: () => Promise<unknown>
  reusableKey?: boolean
}) {
  const timer = window.setTimeout(() => send(key), HOLD_MS)
  entries.set(key, { message, remove, reusableKey, timer, state: "held" })
  publish()
}

// Cancels a held deletion, or clears the notice of a failed one.
export function undo(key: string) {
  window.clearTimeout(entries.get(key)?.timer)
  entries.delete(key)
  publish()
}

// The countdown stops while the notice is pointed at or focused, and starts over after.
export function holdDelete(key: string) {
  const entry = entries.get(key)
  if (!entry) return
  window.clearTimeout(entry.timer)
  entry.timer = undefined
}

export function resumeDelete(key: string) {
  const entry = entries.get(key)
  if (entry?.state !== "held") return
  window.clearTimeout(entry.timer)
  entry.timer = window.setTimeout(() => send(key), HOLD_MS)
}

window.addEventListener("pagehide", () => {
  for (const key of [...entries.keys()]) send(key)
})

// Tells which records are to be left out of a list.
export function useDeleted(): (key: string) => boolean {
  useSyncExternalStore(subscribe, () => version)
  return (key) => {
    const state = entries.get(key)?.state
    return gone.has(key) || state === "held" || state === "sending"
  }
}

// Runs `reload` after a held deletion has been carried out.
export function useOnDeleted(reload: () => void) {
  const latest = useRef(reload)
  useEffect(() => {
    latest.current = reload
  })
  useEffect(() => {
    const listener = () => latest.current()
    deletedListeners.add(listener)
    return () => void deletedListeners.delete(listener)
  }, [])
}

// The notices to show here: all of them in the frontmost place, and none elsewhere.
export function useNotices(): Notice[] {
  const [id] = useState(() => Symbol())
  useLayoutEffect(() => {
    hosts = [...hosts, id]
    publish()
    return () => {
      hosts = hosts.filter((host) => host !== id)
      // A notice that goes with its dialog while pointed at or focused is never left, so
      // the countdown starts over here.
      for (const [key, entry] of entries) {
        if (entry.timer === undefined) resumeDelete(key)
      }
      publish()
    }
  }, [id])
  const front = useSyncExternalStore(subscribe, () => hosts[hosts.length - 1] === id)
  const all = useSyncExternalStore(subscribe, () => notices)
  return front ? all : []
}
