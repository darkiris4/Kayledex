import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import { ACTION_ACCENT, ACTION_PLAIN, Group, ROW, Section } from "@/components/ui/page"
import { Checkbox } from "@/components/ui/checkbox"

// The transcript of all of a student's official course records. It belongs to no school
// year, so it stands apart from the yearly reports.
export function TranscriptCard({
  studentId,
  onArchived,
}: {
  studentId: string
  onArchived: () => void
}) {
  const [official, setOfficial] = useState<boolean | null>(null)
  const [signature, setSignature] = useState(false)
  const [descriptions, setDescriptions] = useState(false)
  const [archiving, setArchiving] = useState(false)

  useEffect(() => {
    api.courseRecords
      .list(studentId)
      .then((records) => setOfficial(records.some((r) => r.official)))
  }, [studentId])

  const url = (format: "pdf" | "csv") =>
    `/api/reports/transcript?student_id=${studentId}&signature=${signature}&descriptions=${descriptions}&format=${format}`

  async function archive() {
    setArchiving(true)
    try {
      await api.archivedReports.create({
        student_id: studentId,
        kind: "transcript",
        signature,
        descriptions,
      })
      onArchived()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to archive")
    } finally {
      setArchiving(false)
    }
  }

  if (official === null) return null

  return (
    <Section title="Transcript" label="Transcript" foot="Built from official course records.">
      <Group>
        {!official ? (
          <li className={`${ROW} text-muted-foreground`}>
            A transcript lists official course records. Finalise a course record to start it.
          </li>
        ) : (
          <>
            <li className={ROW}>
              <Checkbox
                id="transcript-signature"
                checked={signature}
                onCheckedChange={(checked) => setSignature(checked === true)}
              />
              <label htmlFor="transcript-signature" className="flex min-h-11 flex-1 items-center">
                Signature line
              </label>
            </li>
            <li className={ROW}>
              <Checkbox
                id="transcript-descriptions"
                checked={descriptions}
                onCheckedChange={(checked) => setDescriptions(checked === true)}
              />
              <label htmlFor="transcript-descriptions" className="flex min-h-11 flex-1 items-center">
                Course descriptions
              </label>
            </li>
            <li className={`${ROW} justify-end gap-1.5`}>
              <a className={ACTION_ACCENT} aria-label="Download PDF" href={url("pdf")}>
                PDF
              </a>
              <a className={ACTION_PLAIN} aria-label="Download CSV" href={url("csv")}>
                CSV
              </a>
              <button
                type="button"
                className={ACTION_PLAIN}
                aria-label="Archive PDF"
                disabled={archiving}
                onClick={archive}
              >
                Archive
              </button>
            </li>
          </>
        )}
      </Group>
    </Section>
  )
}
