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
  const radius = 26
  const around = 2 * Math.PI * radius
  return (
    <div className="relative size-16 shrink-0" role="img" aria-label={label}>
      <svg viewBox="0 0 64 64" className="size-full -rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="7" className="stroke-muted" />
        {done > 0 && (
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={around}
            strokeDashoffset={around * (1 - done / total)}
            className="stroke-primary transition-[stroke-dashoffset] duration-500 ease-(--ease-spring)"
          />
        )}
      </svg>
      <span aria-hidden className="absolute inset-0 flex items-center justify-center text-sm font-semibold">
        {done}/{total}
      </span>
    </div>
  )
}
