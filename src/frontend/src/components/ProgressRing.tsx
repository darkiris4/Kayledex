// How much of something is done, as a ring with the counts inside.
export function ProgressRing({
  done,
  total,
  label,
}: {
  done: number
  total: number
  label: string
}) {
  const radius = 45
  const around = 2 * Math.PI * radius
  return (
    <div className="relative size-28 shrink-0" role="img" aria-label={label}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="11" className="stroke-muted" />
        {done > 0 && (
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            strokeWidth="11"
            strokeLinecap="round"
            strokeDasharray={around}
            strokeDashoffset={around * (1 - done / total)}
            className="stroke-primary transition-[stroke-dashoffset] duration-500 ease-(--ease-spring)"
          />
        )}
      </svg>
      <span aria-hidden className="absolute inset-0 flex flex-col items-center justify-center leading-tight">
        <span className="text-[26px] font-bold tracking-[-0.02em] tabular-nums">
          {done}/{total}
        </span>
        <span className="text-xs text-muted-foreground">done</span>
      </span>
    </div>
  )
}
