import type { RoutineDayItem } from "@/lib/api"

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(":").map(Number)
  return hours * 60 + minutes
}

// The items to mark "Now" and "Next", among those with a start time that are neither
// logged nor skipped. An item is current from its start for its usual length, or until
// the following one starts when it has none.
export function nowAndNext(entries: RoutineDayItem[], time: string) {
  const at = minutesOf(time)
  const timed = entries.filter((e) => e.item.start_time)
  let now: string | undefined
  let next: string | undefined
  timed.forEach((entry, index) => {
    if (entry.record_id || entry.skipped) return
    const start = minutesOf(entry.item.start_time!)
    if (start > at) {
      next ??= entry.item.id
      return
    }
    const following = timed[index + 1]?.item.start_time
    const end = entry.item.duration_minutes
      ? start + entry.item.duration_minutes
      : following
        ? minutesOf(following)
        : 24 * 60
    if (at < end) now = entry.item.id
  })
  return { now, next }
}
