import { useState } from "react"
import { api } from "@/lib/api"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function SignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [password, setPassword] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await api.auth.login(password)
      await onSignedIn()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          <div className="flex flex-col items-center gap-2 text-center">
            <img src="/logo.png" alt="" className="h-16 w-16" />
            <h1 className="text-2xl font-semibold">Sign in to Kayledex</h1>
          </div>
          <form onSubmit={submit} className="flex flex-col gap-4">
            {/* There are no accounts; the name lets a password manager file the password. */}
            <input type="text" autoComplete="username" value="kayledex" readOnly hidden />
            <div className="flex flex-col gap-2">
              <Label htmlFor="sign-in-password">Password</Label>
              <Input
                id="sign-in-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={saving || !password}>
              {saving ? "Signing in…" : "Sign in"}
            </Button>
          </form>
          <p className="text-center text-xs text-muted-foreground">
            A forgotten password is reset on the server. The README says how.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
