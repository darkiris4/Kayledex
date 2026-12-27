import { useState } from "react"
import { api } from "@/lib/api"
import { useAuth } from "@/context/AuthContext"
import { useStudents } from "@/context/StudentContext"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const MIN_LENGTH = 8

function PasswordField({
  id,
  label,
  value,
  onChange,
  current,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  current?: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="password"
        autoComplete={current ? "current-password" : "new-password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

// Runs a change and says how it went.
function useChange() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  async function run(change: () => Promise<void>, message: string) {
    setSaving(true)
    setError(null)
    setDone(null)
    try {
      await change()
      setDone(message)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save")
    } finally {
      setSaving(false)
    }
  }

  const note = (
    <>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {done && <p role="status" className="text-sm text-muted-foreground">{done}</p>}
    </>
  )
  return { saving, run, note }
}

// Sets the first password, which turns sign-in on, or replaces it.
function PasswordCard() {
  const { status, refresh } = useAuth()
  const [current, setCurrent] = useState("")
  const [password, setPassword] = useState("")
  const [again, setAgain] = useState("")
  const { saving, run, note } = useChange()
  const ready =
    password.length >= MIN_LENGTH && password === again && (!status.enabled || current !== "")

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!ready) return
    const message = status.enabled ? "Password changed." : "Sign-in is on."
    run(async () => {
      await api.auth.setPassword(password, status.enabled ? current : undefined)
      setCurrent("")
      setPassword("")
      setAgain("")
      await refresh()
    }, message)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {status.enabled ? "Change password" : "Shared password"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {status.enabled
            ? "Changing it signs every other browser out."
            : "Anyone who can reach this address can read and change every record. With a password set, Kayledex asks for it first. Everyone who uses the app shares the one password."}
        </p>
        {!window.isSecureContext && (
          <p className="text-sm text-muted-foreground">
            This address is plain HTTP, so others on the network could read the password as it
            is sent. The README says how to set up HTTPS.
          </p>
        )}
        <form onSubmit={submit} className="flex flex-col gap-3">
          {status.enabled && (
            <PasswordField
              id="password-current"
              label="Current password"
              value={current}
              onChange={setCurrent}
              current
            />
          )}
          <PasswordField id="password-new" label="New password" value={password} onChange={setPassword} />
          <PasswordField id="password-again" label="Repeat new password" value={again} onChange={setAgain} />
          <p className="text-xs text-muted-foreground">
            At least {MIN_LENGTH} characters.
            {again && password !== again ? " The two do not match." : ""}
          </p>
          {note}
          <Button type="submit" size="sm" className="self-start" disabled={saving || !ready}>
            {status.enabled ? "Change password" : "Turn on sign-in"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

function DashboardTokenCard() {
  const { status, refresh } = useAuth()
  const { activeStudent } = useStudents()
  const [token, setToken] = useState<string | null>(null)
  const { saving, run, note } = useChange()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Dashboard token</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          Lets a dashboard tile read a student's learning summary, and nothing else, without the
          password.
        </p>
        {token && (
          <div className="flex flex-col gap-1">
            <p className="text-sm">Copy it now. It is not shown again.</p>
            <code className="break-all rounded bg-muted px-2 py-1 text-sm">{token}</code>
            <p className="text-xs text-muted-foreground">
              Send it as <code>Authorization: Bearer …</code> to{" "}
              <code className="break-all">
                /api/dashboard/learning?student_id={activeStudent?.id}
              </code>
            </p>
          </div>
        )}
        {note}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={saving}
            onClick={() =>
              run(async () => {
                setToken((await api.auth.createReadToken()).token)
                await refresh()
              }, "Token made.")
            }
          >
            {status.has_read_token ? "Replace token" : "Make a token"}
          </Button>
          {status.has_read_token && (
            <Button
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() =>
                run(async () => {
                  await api.auth.deleteReadToken()
                  setToken(null)
                  await refresh()
                }, "Token removed.")
              }
            >
              Remove token
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function TurnOffCard() {
  const { refresh, signOut } = useAuth()
  const [current, setCurrent] = useState("")
  const { saving, run, note } = useChange()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    run(async () => {
      await api.auth.disable(current)
      await refresh()
    }, "Sign-in is off.")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sign out or turn off</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Button size="sm" variant="outline" className="self-start" onClick={signOut}>
          Sign out of this browser
        </Button>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <PasswordField
            id="password-off"
            label="Password, to turn sign-in off"
            value={current}
            onChange={setCurrent}
            current
          />
          {note}
          <Button
            type="submit"
            size="sm"
            variant="destructive"
            className="self-start"
            disabled={saving || !current}
          >
            Turn off sign-in
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

export function SignInCards() {
  const { status } = useAuth()
  return (
    <>
      {/* Keyed so that the form starts empty once sign-in is on or off. */}
      <PasswordCard key={String(status.enabled)} />
      {status.enabled && <DashboardTokenCard />}
      {status.enabled && <TurnOffCard />}
    </>
  )
}
