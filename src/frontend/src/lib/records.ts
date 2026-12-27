import type { CourseLevel, CourseRecordVersion, FinaliseProposal } from "@/lib/api"

export const LEVEL_LABELS: Record<CourseLevel, string> = { honors: "Honors", ap: "AP" }

export function creditText(credit: number): string {
  return `${credit} ${credit === 1 ? "credit" : "credits"}`
}

export function versionGrade(version: CourseRecordVersion): string {
  if (version.grade_text) return version.grade_text
  const letter = version.grade_letter ? ` (${version.grade_letter})` : ""
  return `grade ${version.grade_percentage}%${letter}`
}

export function versionCredit(version: CourseRecordVersion): string | null {
  if (version.credit == null) return null
  return version.credit_earned
    ? creditText(version.credit_earned)
    : `${creditText(version.credit)} not earned`
}

// Whether full credit is proposed for the grade, as the server decides it: a letter
// stands for the percentage it starts at, and a grade naming neither passes.
export function passes(proposal: FinaliseProposal, typed: string): boolean {
  let percentage = proposal.grade_percentage
  if (percentage == null) {
    const number = /^(\d{1,3}(?:\.\d{1,2})?)\s*%?$/.exec(typed.trim())
    if (number && Number(number[1]) <= 100) percentage = Number(number[1])
    else {
      const band = proposal.bands.find(
        (b) => b.letter.toLowerCase() === typed.trim().toLowerCase(),
      )
      percentage = band ? band.min_percentage : null
    }
  }
  return percentage == null || percentage >= proposal.passing_percentage
}
