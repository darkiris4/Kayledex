import { useEffect } from "react"
import { useLocation } from "react-router-dom"
import { clearLoadError, useLoadError } from "@/lib/loadErrors"
import { Button } from "@/components/ui/button"

export function LoadErrorMessage({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-destructive/10 px-4 py-3 text-destructive"
    >
      <span>Could not load from the server. What is shown may be incomplete.</span>
      <Button size="sm" variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}

// Shown above a screen that could not be read in full, until another screen is opened.
export function LoadError() {
  const { pathname } = useLocation()
  const failed = useLoadError()

  useEffect(() => clearLoadError, [pathname])

  if (!failed) return null
  return (
    <div className="mb-4">
      <LoadErrorMessage onRetry={() => window.location.reload()} />
    </div>
  )
}
