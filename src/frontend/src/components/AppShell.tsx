import { useEffect, type ReactNode } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import { BookOpen, CalendarDays, FolderOpen, Search, Settings, Sun } from "lucide-react"
import { AccountMenu } from "@/components/AccountMenu"

const PLACES = [
  { to: "/", label: "Today", icon: Sun, paths: ["/"] },
  { to: "/calendar", label: "Calendar", icon: CalendarDays, paths: ["/calendar"] },
  { to: "/academics", label: "Learning", icon: BookOpen, paths: ["/academics"] },
  { to: "/compliance", label: "Records", icon: FolderOpen, paths: ["/compliance", "/reports", "/courses", "/graduation", "/reading"] },
]

// The four places, shown as bottom tabs on phones and in the sidebar on larger screens.
function Places({ layout }: { layout: "tabs" | "sidebar" }) {
  const { pathname } = useLocation()
  return (
    <>
      {PLACES.map(({ to, label, icon: Icon, paths }) => {
        const current = paths.some((p) => pathname === p || (p !== "/" && pathname.startsWith(`${p}/`)))
        return (
          <Link
            key={to}
            to={to}
            aria-current={current ? "page" : undefined}
            className={
              layout === "tabs"
                ? `flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                    current ? "text-primary" : "text-muted-foreground"
                  }`
                : `flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                    current ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`
            }
          >
            <Icon className={layout === "tabs" ? "size-5" : "size-4"} />
            {label}
          </Link>
        )
      })}
    </>
  )
}

function Logo() {
  return (
    <Link to="/" className="flex min-h-11 min-w-0 items-center gap-2">
      <img src="/logo.png" alt="" className="h-9 w-9 shrink-0" />
      <h1 className="truncate text-lg font-bold text-primary">KAYLEDEX</h1>
    </Link>
  )
}

// "/" and Ctrl or Command with K open the search from anywhere, except while typing or
// while a dialog is open.
function useSearchShortcut() {
  const navigate = useNavigate()
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const chord = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k"
      const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey
      if (!chord && !slash) return
      const target = event.target as HTMLElement
      if (slash && target.closest("input, textarea, select, [contenteditable]")) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      event.preventDefault()
      const field = document.querySelector<HTMLInputElement>('input[type="search"]')
      if (field) field.focus()
      else navigate("/search")
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [navigate])
}

export function AppShell({ children }: { children: ReactNode }) {
  useSearchShortcut()
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col gap-4 overflow-y-auto border-r bg-sidebar p-3 md:flex">
        <Logo />
        <Link
          to="/search"
          aria-label="Search"
          className="flex min-h-11 items-center gap-2 rounded-lg border bg-background px-3 text-sm text-muted-foreground hover:text-foreground"
        >
          <Search className="size-4" />
          <span className="flex-1">Search</span>
          <kbd className="rounded border px-1.5 text-xs pointer-coarse:hidden">/</kbd>
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-1">
          <Places layout="sidebar" />
        </nav>
        <div className="mt-auto flex flex-col gap-1 border-t pt-3">
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${
                isActive ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`
            }
          >
            <Settings className="size-4" />
            Settings
          </NavLink>
          <AccountMenu variant="sidebar" />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header
          data-slot="app-header"
          className="sticky top-0 z-40 flex items-center justify-between gap-2 border-b bg-background/75 px-4 py-2 backdrop-blur-md md:hidden"
        >
          <Logo />
          <div className="flex min-w-0 items-center gap-1">
            <Link
              to="/search"
              aria-label="Search"
              className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Search className="size-5" />
            </Link>
            <AccountMenu variant="header" />
          </div>
        </header>
        {/* The bottom padding keeps the last of a page clear of the tabs. */}
        <main className="mx-auto max-w-5xl px-4 py-6 pb-24 md:pb-6">{children}</main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-background md:hidden"
      >
        <Places layout="tabs" />
      </nav>
    </div>
  )
}
