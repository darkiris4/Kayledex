import { useTheme, type Accent } from "@/context/ThemeContext"
import { cn } from "@/lib/utils"

// Swatch shades follow the accent colours of index.css, which are lighter in the dark
// theme, so that a swatch shows what the current theme will apply.
const ACCENT_OPTIONS: { value: Accent; label: string; swatch: string }[] = [
  { value: "default", label: "Kayledex", swatch: "bg-[#007f9e] dark:bg-[#3cb9dc]" },
  { value: "blue", label: "Blue", swatch: "bg-[#3a6fe0] dark:bg-[#6b94ff]" },
  { value: "green", label: "Green", swatch: "bg-[#2b9a5f] dark:bg-[#4cc38a]" },
  { value: "purple", label: "Purple", swatch: "bg-[#8a55d6] dark:bg-[#b48cf5]" },
  { value: "rose", label: "Rose", swatch: "bg-[#d4457c] dark:bg-[#f27aa5]" },
]

export function AccentPicker() {
  const { accent, setAccent } = useTheme()
  return (
    <span role="group" aria-label="Accent colour" className="flex flex-wrap">
      {ACCENT_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          title={option.label}
          aria-label={option.label}
          aria-pressed={accent === option.value}
          onClick={() => setAccent(option.value)}
          className="flex size-11 items-center justify-center rounded-full"
        >
          <span
            className={cn(
              "size-[26px] rounded-full",
              option.swatch,
              accent === option.value && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
            )}
          />
        </button>
      ))}
    </span>
  )
}
