import { useState } from "react"
import { api, type ImportSummary } from "@/lib/api"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

function Summary({ summary }: { summary: ImportSummary }) {
  const counts = Object.entries(summary.counts).filter(([, count]) => count > 0)
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-3 text-sm">
      <p className="font-medium">{summary.family_name}</p>
      <p>{summary.students.length ? summary.students.join(", ") : "No students"}</p>
      {counts.length > 0 && (
        <p className="text-muted-foreground">
          {counts.map(([name, count]) => `${name.charAt(0).toUpperCase()}${name.slice(1)}: ${count}`).join(" · ")}
        </p>
      )}
      {summary.name_in_use && (
        <p>
          A family with this name is already here. Importing adds a second one beside it; the
          two are not merged.
        </p>
      )}
      {summary.warnings.map((warning) => (
        <p key={warning}>{warning}</p>
      ))}
    </div>
  )
}

// Adds the family of an export as a new family. The file is checked and described first.
export function ImportCard({ onImported }: { onImported: (summary: ImportSummary) => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [imported, setImported] = useState<ImportSummary | null>(null)

  async function choose(chosen: File | null) {
    setFile(chosen)
    setPreview(null)
    setImported(null)
    setError(null)
    if (!chosen) return
    setBusy(true)
    try {
      setPreview(await api.imports.preview(chosen))
    } catch (err) {
      setError(err instanceof Error ? err.message : "The file could not be read")
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const summary = await api.imports.create(file)
      setImported(summary)
      setPreview(null)
      onImported(summary)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nothing was imported")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Import</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="import-file">A family's export from Kayledex</Label>
          <Input
            id="import-file"
            type="file"
            accept=".zip,.json,application/zip,application/json"
            disabled={busy}
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
          />
          <p className="text-xs text-muted-foreground">
            Use the full backup ZIP; the JSON export has no photos or files. It is added as a
            new family, and nothing already here is changed.
          </p>
        </div>
        {busy && <p className="text-sm text-muted-foreground">Reading the file…</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {preview && (
          <>
            <Summary summary={preview} />
            <Button size="sm" className="self-start" onClick={add} disabled={busy}>
              Import this family
            </Button>
          </>
        )}
        {imported && (
          <>
            <p role="status" className="text-sm font-medium">
              Imported.
            </p>
            <Summary summary={{ ...imported, name_in_use: false }} />
          </>
        )}
      </CardContent>
    </Card>
  )
}
