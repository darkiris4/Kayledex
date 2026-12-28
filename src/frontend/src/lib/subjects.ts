import type { Subject } from "@/lib/api"

const NAMED: [RegExp, string][] = [
  [/math|algebra|geometry|arithmetic|calculus/i, "#4a78f0"],
  [/read|literature|phonics/i, "#f0704e"],
  [/writ|english|grammar|spelling|language/i, "#a463e8"],
  [/science|biology|chemistry|physics|nature/i, "#2fae78"],
  [/social|history|geography|civics|government/i, "#e0a21f"],
  [/art|music|drawing/i, "#ee5a9a"],
  [/gym|physical|health|sport/i, "#2fa9c4"],
]

const OTHERS = ["#4a78f0", "#f0704e", "#a463e8", "#2fae78", "#e0a21f", "#ee5a9a", "#2fa9c4"]

// A subject's own colour, or else one suggested by its name, which stays the same
// wherever the subject shows.
export function subjectColor(subject: Pick<Subject, "name"> & { color?: string | null }): string {
  if (subject.color) return subject.color
  const named = NAMED.find(([pattern]) => pattern.test(subject.name))
  if (named) return named[1]
  const sum = [...subject.name].reduce((total, c) => total + c.charCodeAt(0), 0)
  return OTHERS[sum % OTHERS.length]
}
