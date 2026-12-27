import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"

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
    <Card role="region" aria-label="Transcript">
      <CardHeader>
        <CardTitle className="text-base">Transcript</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!official ? (
          <p className="text-sm text-muted-foreground">
            A transcript lists official course records. Finalise one under Courses to start it.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <div className="flex items-center gap-2 pointer-coarse:min-h-11">
                <Checkbox
                  id="transcript-signature"
                  checked={signature}
                  onCheckedChange={(checked) => setSignature(checked === true)}
                />
                <Label htmlFor="transcript-signature">Signature line</Label>
              </div>
              <div className="flex items-center gap-2 pointer-coarse:min-h-11">
                <Checkbox
                  id="transcript-descriptions"
                  checked={descriptions}
                  onCheckedChange={(checked) => setDescriptions(checked === true)}
                />
                <Label htmlFor="transcript-descriptions">Course descriptions</Label>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <a href={url("pdf")}>Download PDF</a>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href={url("csv")}>Download CSV</a>
              </Button>
              <Button size="sm" variant="outline" disabled={archiving} onClick={archive}>
                Archive PDF
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
