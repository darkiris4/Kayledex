import { useState } from "react"

// Open state for a dialog that either keeps its own or is driven by its parent.
export function useDialogState(open?: boolean, onOpenChange?: (open: boolean) => void) {
  const [ownOpen, setOwnOpen] = useState(false)
  const controlled = open !== undefined
  return {
    controlled,
    open: controlled ? open : ownOpen,
    setOpen: (next: boolean) => {
      if (!controlled) setOwnOpen(next)
      onOpenChange?.(next)
    },
  }
}
