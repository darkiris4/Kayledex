import { type ReactNode } from "react"
import { cn } from "@/lib/utils"

// A group of fields under a small capital heading, as the settings screens show them.
export function Panel({
  title,
  action,
  className,
  children,
}: {
  title?: ReactNode
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section data-slot="card" className="flex min-w-0 flex-col gap-2">
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4">
          <h2 className="text-xs font-semibold tracking-[0.06em] break-words text-muted-foreground uppercase">
            {title}
          </h2>
          {action}
        </div>
      )}
      <div
        className={cn(
          "flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 shadow-[var(--card-shadow)]",
          className,
        )}
      >
        {children}
      </div>
    </section>
  )
}
