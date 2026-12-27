import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { api, type AuthStatus } from "@/lib/api"
import { SignIn } from "@/pages/SignIn"

const OFF: AuthStatus = { enabled: false, signed_in: false, has_read_token: false }

interface AuthContextValue {
  status: AuthStatus
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

// Holds the app back until the password has been given, where one is set.
export function AuthGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | null>(null)

  async function refresh() {
    try {
      setStatus(await api.auth.status())
    } catch {
      // The app reports a server that cannot be read, and the server decides what may
      // be read whatever is shown here.
      setStatus((known) => known ?? OFF)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  async function signOut() {
    await api.auth.logout()
    window.location.assign("/")
  }

  if (!status) return null
  if (status.enabled && !status.signed_in) return <SignIn onSignedIn={refresh} />

  return (
    <AuthContext.Provider value={{ status, refresh, signOut }}>{children}</AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within an AuthGate")
  return ctx
}
