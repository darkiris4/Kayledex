import { useCallback, useEffect, useRef, useState } from "react"
import { api, type Attachment, type AttachmentAssociationType } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { DocumentScannerDialog } from "@/components/DocumentScannerDialog"
import { AttachmentPreviewDialog } from "@/components/AttachmentPreviewDialog"
import { compressImage } from "@/lib/imageCompression"
import { deleteWithUndo, useDeleted, useOnDeleted } from "@/lib/undo"

interface AttachmentManagerProps {
  associatedType: AttachmentAssociationType
  associatedId: string
}

export function AttachmentManager({ associatedType, associatedId }: AttachmentManagerProps) {
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [uploading, setUploading] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [previewing, setPreviewing] = useState<Attachment | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const reload = useCallback(() => {
    api.attachments.list(associatedType, associatedId).then(setAttachments)
  }, [associatedType, associatedId])

  useEffect(() => {
    reload()
  }, [reload])

  async function uploadFile(file: File) {
    setUploading(true)
    try {
      const compressed = await compressImage(file)
      await api.attachments.upload(associatedType, associatedId, compressed)
      reload()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    await uploadFile(file)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const deleted = useDeleted()
  useOnDeleted(reload)

  function handleDelete(attachment: Attachment) {
    deleteWithUndo({
      key: `attachment:${attachment.id}`,
      message: `Removed ${attachment.filename}`,
      remove: () => api.attachments.delete(attachment.id),
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {attachments.filter((a) => !deleted(`attachment:${a.id}`)).map((a) => (
        <span key={a.id} className="flex min-w-0 items-center rounded-full bg-muted pl-3 text-[13px] font-semibold">
          <button type="button" onClick={() => setPreviewing(a)} className="min-h-11 min-w-0 truncate">
            📎 {a.filename}
          </button>
          <button
            type="button"
            onClick={() => handleDelete(a)}
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-destructive"
            aria-label={`Remove ${a.filename}`}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp,application/pdf"
        onChange={handleFileChange}
        className="hidden"
      />
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="px-2 text-[13px] text-primary"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
      >
        {uploading ? "Uploading…" : "+ Attach"}
      </Button>
      {typeof navigator !== "undefined" && navigator.mediaDevices && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="px-2 text-[13px] text-primary"
          disabled={uploading}
          onClick={() => setScannerOpen(true)}
        >
          Scan
        </Button>
      )}
      <DocumentScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onScanned={uploadFile}
      />
      <AttachmentPreviewDialog
        attachment={previewing}
        onOpenChange={(open) => !open && setPreviewing(null)}
      />
    </div>
  )
}
