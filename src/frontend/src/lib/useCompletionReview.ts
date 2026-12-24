import { useState } from "react"
import { api, type Enrollment } from "@/lib/api"

// Which enrollment's completion review is open. It opens on request, or by itself for
// one that has reached full progress. Closing it dismisses it until the lessons change.
export function useCompletionReview(enrollments: Enrollment[]) {
  const [open, setOpen] = useState<Enrollment | null>(null)
  // Copies already closed, so that one does not reopen before the list is read again.
  const [closed] = useState(() => new WeakSet<Enrollment>())

  // Switching to another student leaves the review behind.
  if (open && enrollments.length > 0 && open.student_id !== enrollments[0].student_id) {
    setOpen(null)
  }

  const due = enrollments.find((e) => e.review_due && !closed.has(e))
  if (!open && due) setOpen(due)

  function close(onDismissed: () => void) {
    if (!open) return
    enrollments.filter((e) => e.id === open.id).forEach((e) => closed.add(e))
    closed.add(open)
    api.completionReview.dismiss(open.id).then(onDismissed)
    setOpen(null)
  }

  return { reviewing: open, review: setOpen, close }
}
