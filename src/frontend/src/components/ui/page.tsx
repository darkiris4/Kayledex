import { type ComponentProps, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { AccountMenu } from "@/components/AccountMenu"
import { subjectColor } from "@/lib/subjects"
import { cn } from "@/lib/utils"

// The large title of a screen, with a line under it and its actions. On narrow screens,
// which have no sidebar, a screen of the main places also offers the account menu.
export function PageHeader({
  title,
  sub,
  actions,
  account = true,
}: {
  title: ReactNode
  sub?: ReactNode
  actions?: ReactNode
  account?: boolean
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2 pt-3">
      {/* A screen's own title is never split inside a word: the actions wrap below it
          instead. A title taken from a record may be, however long its words. */}
      <div className={cn("flex-1 basis-32", account ? "min-w-min" : "min-w-0")}>
        <h1 className="text-[34px] leading-[1.1] font-bold tracking-[-0.02em] text-balance break-words">
          {title}
        </h1>
        {sub && <p className="mt-0.5 text-[15px] text-muted-foreground">{sub}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {actions}
        {account && (
          <div className="nav:hidden">
            <AccountMenu variant="header" />
          </div>
        )}
      </div>
    </header>
  )
}

// The way back to the screen above.
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="-mb-6 flex min-h-11 items-center gap-0.5 self-start pr-2 font-semibold text-primary"
    >
      <ChevronLeft aria-hidden className="size-5" />
      {children}
    </Link>
  )
}

// The stack of sections that makes up a screen.
export function Screen({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-6", className)} {...props} />
}

// A group of related things under a small capital heading, with a note under it.
export function Section({
  title,
  aside,
  foot,
  label,
  className,
  children,
}: {
  title?: ReactNode
  // Follows the heading in ordinary type.
  aside?: ReactNode
  foot?: ReactNode
  // Makes the section a region with this name.
  label?: string
  className?: string
  children: ReactNode
}) {
  return (
    <section aria-label={label} className={cn("flex min-w-0 flex-col gap-2", className)}>
      {title && (
        <h2 className="px-4 text-xs font-semibold tracking-[0.06em] break-words text-muted-foreground uppercase">
          {title}
          {aside && <span className="font-medium tracking-normal normal-case"> · {aside}</span>}
        </h2>
      )}
      {children}
      {foot && <div className="px-4 text-[13px] text-muted-foreground">{foot}</div>}
    </section>
  )
}

// The rounded white box holding the rows of a list.
export const GROUP = "rows overflow-hidden rounded-xl bg-card shadow-[var(--card-shadow)]"

export function Group({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn(GROUP, className)} {...props} />
}

export const ROW = "flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left"

export function RowText({ title, detail }: { title: ReactNode; detail?: ReactNode }) {
  return (
    <span className="min-w-0 flex-1 break-words">
      <span className="block font-semibold">{title}</span>
      {detail && <span className="block text-[13px] text-muted-foreground">{detail}</span>}
    </span>
  )
}

export function Chevron() {
  return <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground/70" />
}

// The coloured square that stands for a subject or a kind of row.
export function Tile({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="flex size-[34px] shrink-0 items-center justify-center rounded-[10px] text-[15px] font-bold text-white"
      style={{ backgroundColor: color }}
    >
      {children}
    </span>
  )
}

export function SubjectTile({ name, color }: { name: string; color?: string | null }) {
  return <Tile color={subjectColor({ name, color })}>{name.charAt(0).toUpperCase()}</Tile>
}

const TONES = {
  plain: "bg-muted text-foreground",
  accent: "bg-soft text-primary",
  good: "bg-good/15 text-good",
  warn: "bg-warn/15 text-warn",
}

export const PILL =
  "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] font-semibold whitespace-nowrap"

export function Pill({
  tone = "plain",
  className,
  ...props
}: ComponentProps<"span"> & { tone?: keyof typeof TONES }) {
  return <span className={cn(PILL, TONES[tone], className)} {...props} />
}

export function Bar({ value, label, className }: { value: number; label: string; className?: string }) {
  const shown = Math.max(0, Math.min(100, value))
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown)}
      className={cn("block h-1.5 overflow-hidden rounded-full bg-border", className)}
    >
      <span
        className="block h-full rounded-full bg-primary transition-[width] duration-500 ease-(--ease-spring)"
        style={{ width: `${shown}%` }}
      />
    </span>
  )
}

export function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-[14px] bg-muted px-3.5 py-3 break-words">
      <p className="text-xs text-muted-foreground">{label}</p>
      {children}
    </div>
  )
}

export const SEGMENTED = "inline-flex max-w-full flex-wrap gap-0.5 self-start rounded-[11px] bg-muted p-[3px]"
export const SEGMENT =
  "flex min-h-11 items-center rounded-[9px] px-3.5 text-sm font-semibold text-muted-foreground"
export const SEGMENT_ON = "bg-card !text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.15)]"

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: readonly { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn(SEGMENTED, "dark:bg-muted", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(SEGMENT, value === option.value && SEGMENT_ON)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

// One of a set of choices, shown as a rounded button.
export function Chip({ selected, className, ...props }: ComponentProps<"button"> & { selected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border-2 border-transparent bg-muted px-3.5 py-1 text-left text-[14.5px] font-semibold break-words disabled:opacity-50",
        selected && "border-primary bg-soft text-primary",
        className,
      )}
      {...props}
    />
  )
}

export function Chips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: ReactNode; color?: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Chip key={option.value} selected={value === option.value} onClick={() => onChange(option.value)}>
          {option.color && (
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />
          )}
          {option.label}
        </Chip>
      ))}
    </div>
  )
}

// The rounded links and buttons at the end of a row, such as a report's formats.
export const ACTION =
  "inline-flex min-h-11 min-w-12 shrink-0 items-center justify-center rounded-full px-3.5 text-[13px] font-semibold disabled:opacity-50"
export const ACTION_ACCENT = `${ACTION} bg-soft text-primary`
export const ACTION_PLAIN = `${ACTION} bg-muted`
