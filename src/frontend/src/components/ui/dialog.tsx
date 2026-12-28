import * as React from "react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { UndoNotices } from "@/components/UndoNotices"
import { XIcon } from "lucide-react"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/40 duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

// How far a sheet is pulled down before letting go closes it.
const DISMISS_PX = 80

// The grip at the top of a sheet on phones, which is dragged down to dismiss it. Escape
// and the close button do the same without dragging.
function SheetHandle() {
  const close = React.useRef<HTMLButtonElement>(null)
  const start = React.useRef<number | null>(null)

  function sheetOf(handle: HTMLElement) {
    return handle.parentElement as HTMLElement
  }

  function release(event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    if (start.current === null) return
    const pulled = event.clientY - start.current
    start.current = null
    const sheet = sheetOf(event.currentTarget)
    sheet.style.transition = "transform 150ms ease-out"
    if (cancelled || pulled < DISMISS_PX) {
      sheet.style.transform = ""
      return
    }
    sheet.style.transform = "translateY(100%)"
    window.setTimeout(() => close.current?.click(), 150)
  }

  return (
    <div
      aria-hidden
      data-slot="sheet-handle"
      className="-mb-2 flex h-4 touch-none cursor-grab items-center justify-center sm:hidden"
      onPointerDown={(event) => {
        start.current = event.clientY
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (start.current === null) return
        const sheet = sheetOf(event.currentTarget)
        sheet.style.transition = "none"
        sheet.style.transform = `translateY(${Math.max(0, event.clientY - start.current)}px)`
      }}
      onPointerUp={(event) => release(event, false)}
      onPointerCancel={(event) => release(event, true)}
    >
      <span className="h-[5px] w-10 rounded-full bg-muted-foreground/30" />
      <DialogPrimitive.Close ref={close} hidden />
    </div>
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 grid-cols-[minmax(0,1fr)] gap-4 rounded-[20px] bg-popover px-6 pt-5.5 pb-6 text-[15px] text-popover-foreground shadow-2xl duration-200 outline-none max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-120 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className,
          // A sheet along the bottom edge on phones.
          "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[calc(100dvh-2rem)] max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:overflow-y-auto max-sm:rounded-t-[22px] max-sm:rounded-b-none max-sm:px-5 max-sm:pt-2.5 max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] max-sm:data-open:zoom-in-100 max-sm:data-open:slide-in-from-bottom-10 max-sm:data-closed:zoom-out-100 max-sm:data-closed:slide-out-to-bottom-10"
        )}
        {...props}
      >
        <SheetHandle />
        {children}
        <UndoNotices className="sticky bottom-0" />
        {showCloseButton && (
          <DialogPrimitive.Close data-slot="dialog-close" asChild>
            <Button
              variant="ghost"
              className="absolute top-2 right-2 text-muted-foreground"
              size="icon-sm"
            >
              <XIcon
              />
              <span className="sr-only">Close</span>
            </Button>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex flex-wrap gap-2.5 *:min-w-30 *:flex-1 [&>[data-variant=outline]]:bg-muted [&>[data-variant=outline]]:text-foreground",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Close</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "pr-8 text-[22px] leading-tight font-bold tracking-[-0.01em] break-words",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-[15px] text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
