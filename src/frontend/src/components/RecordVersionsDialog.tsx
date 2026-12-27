import { useEffect, useState } from "react"
import { api, type CourseRecord, type CourseRecordVersion } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { formatMinutes } from "@/lib/format"
import { versionCredit, versionGrade } from "@/lib/records"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

// Every finalised version of a course record, the one in force first.
export function RecordVersionsDialog({
  record,
  onClose,
}: {
  record: CourseRecord
  onClose: () => void
}) {
  const [versions, setVersions] = useState<CourseRecordVersion[]>([])

  useEffect(() => {
    api.courseRecords.versions(record.id).then(setVersions)
  }, [record.id])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug break-words">
            Finalised versions: {record.title}
          </DialogTitle>
        </DialogHeader>
        <ul className="flex flex-col divide-y">
          {versions.map((version, index) => (
            <li key={version.number} className="py-2 break-words">
              <p className="font-medium">
                {toDateString(new Date(version.finalised_at))}
                {index === 0 && (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">(in force)</span>
                )}
              </p>
              <p className="text-sm text-muted-foreground">
                {[
                  version.title,
                  versionGrade(version),
                  formatMinutes(version.minutes_logged),
                  versionCredit(version),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
