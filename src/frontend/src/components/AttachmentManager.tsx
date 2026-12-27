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
    <div className="flex flex-wrap items-center gap-1 pointer-coarse:gap-x-5 pointer-coarse:gap-y-6 pointer-coarse:py-2.5">
      {attachments.filter((a) => !deleted(`attachment:${a.id}`)).map((a) => (
        <span key={a.id} className="flex items-center gap-1 pointer-coarse:gap-5 rounded bg-muted px-1.5 py-0.5 pointer-coarse:px-3 text-xs">
          <button type="button" onClick={() => setPreviewing(a)} className="hover:underline">
            📎 {a.filename}
          </button>
          <button
            type="button"
            onClick={() => handleDelete(a)}
            className="text-muted-foreground hover:text-destructive"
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
        className="h-6 px-2 text-xs"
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
          className="h-6 px-2 text-xs"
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
