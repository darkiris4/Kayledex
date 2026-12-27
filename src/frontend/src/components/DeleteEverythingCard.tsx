import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog"
import { HelpTooltip } from "@/components/HelpTooltip"

const CONFIRM_WORD = "RESET"

export function DeleteEverythingCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState("")
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [backup, setBackup] = useState<string | null>(null)

  useEffect(() => {
    api.admin.factoryResetStatus().then((status) => setEnabled(status.enabled))
  }, [])

  function changeOpen(next: boolean) {
    // Nothing is left to return to once the data is gone.
    if (!next && backup) {
      window.location.href = "/"
      return
    }
    if (resetting) return
    setOpen(next)
    setWord("")
    setError(null)
  }

  async function erase(event: React.FormEvent) {
    event.preventDefault()
    if (word !== CONFIRM_WORD) return
    setResetting(true)
    setError(null)
    try {
      const result = await api.admin.factoryReset(word)
      setBackup(result.backup)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nothing was deleted.")
    } finally {
      setResetting(false)
    }
  }

  if (enabled === null) return null

  return (
    <Card className="border-destructive/50">
      <CardHeader>
        <CardTitle className="text-base text-destructive">Danger Zone</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Label>Delete Everything</Label>
            <HelpTooltip text="Permanently deletes every family, student, school year, subject, and logged record in this installation. A backup is written on the server first. This is meant for wiping test data or truly starting over." />
          </div>
          <p className="text-sm text-muted-foreground">
            Erases all data in this installation and returns it to a fresh-install state.
          </p>
        </div>
        {!enabled ? (
          <p className="text-sm text-muted-foreground">
            This is turned off. To allow it, set <code>ALLOW_FACTORY_RESET=true</code> on the
            server and restart the app. See the README.
          </p>
        ) : (
          <Dialog open={open} onOpenChange={changeOpen}>
            <DialogTrigger asChild>
              <Button variant="destructive" size="sm" className="self-start">
                Delete Everything
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{backup ? "Everything was deleted" : "Are you sure?"}</DialogTitle>
              </DialogHeader>
              {backup ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    A backup was saved on the server, in the backups folder, as{" "}
                    <code className="break-all">{backup}</code>
                  </p>
                  <DialogFooter>
                    <Button onClick={() => changeOpen(false)}>Continue</Button>
                  </DialogFooter>
                </>
              ) : (
                <form onSubmit={erase} className="flex flex-col gap-4">
                  <p className="text-sm text-muted-foreground">
                    This deletes every family, student, school year, subject, activity,
                    assignment, and setting stored in this installation. A backup is written on
                    the server first; getting the data back means restoring it there.
                  </p>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="reset-word">Type {CONFIRM_WORD} to confirm</Label>
                    <Input
                      id="reset-word"
                      autoComplete="off"
                      autoCapitalize="characters"
                      value={word}
                      onChange={(e) => setWord(e.target.value)}
                    />
                  </div>
                  {error && <p className="text-sm text-destructive">{error}</p>}
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled={resetting || word !== CONFIRM_WORD}
                    >
                      {resetting ? "Deleting…" : "Delete Everything"}
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </DialogContent>
          </Dialog>
        )}
      </CardContent>
    </Card>
  )
}
