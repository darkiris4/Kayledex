import { useEffect, type ReactNode } from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import { BookOpen, Calendar, FileCheck, Search, SlidersHorizontal, Sun } from "lucide-react"
import { AccountMenu } from "@/components/AccountMenu"

const PLACES = [
  { to: "/", label: "Today", icon: Sun, paths: ["/"] },
  { to: "/calendar", label: "Calendar", icon: Calendar, paths: ["/calendar"] },
  { to: "/academics", label: "Learning", icon: BookOpen, paths: ["/academics"] },
  { to: "/compliance", label: "Records", icon: FileCheck, paths: ["/compliance", "/reports", "/courses", "/graduation", "/reading"] },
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
                ? `flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-semibold ${
                    current ? "text-primary" : "text-muted-foreground"
                  }`
                : sideLink(current)
            }
          >
            <Icon className="size-[22px]" strokeWidth={1.8} />
            {label}
          </Link>
        )
      })}
    </>
  )
}

function sideLink(current: boolean) {
  return `flex min-h-11 items-center gap-3 rounded-lg px-3 font-semibold ${
    current ? "bg-soft text-primary" : "text-foreground hover:bg-muted"
  }`
}

function Logo() {
  return (
    <Link to="/" className="flex min-h-11 min-w-0 items-center gap-2.5 px-2.5">
      <img src="/logo.png" alt="" className="size-7 shrink-0" />
      <span className="truncate font-round text-xl font-bold tracking-[-0.01em] text-primary">Kayledex</span>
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
  const { pathname } = useLocation()
  return (
    <div className="min-h-screen nav:flex">
      <aside className="sticky top-0 hidden h-dvh w-63 shrink-0 flex-col gap-1.5 overflow-y-auto border-r bg-[color-mix(in_srgb,var(--card)_70%,var(--background))] px-3.5 pt-5.5 pb-4.5 nav:flex">
        <Logo />
        <AccountMenu variant="sidebar" />
        <nav aria-label="Main" className="mt-2.5 flex flex-col gap-0.5">
          <Places layout="sidebar" />
        </nav>
        <div className="mt-auto flex flex-col gap-0.5 pt-3">
          <Link
            to="/search"
            aria-label="Search"
            aria-current={pathname === "/search" ? "page" : undefined}
            className={sideLink(pathname === "/search")}
          >
            <Search className="size-[22px]" strokeWidth={1.8} />
            <span className="flex-1">Search</span>
            <kbd className="rounded border px-1.5 text-xs font-medium text-muted-foreground pointer-coarse:hidden">/</kbd>
          </Link>
          <NavLink to="/settings" className={({ isActive }) => sideLink(isActive)}>
            <SlidersHorizontal className="size-[22px]" strokeWidth={1.8} />
            Settings
          </NavLink>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* The bottom padding keeps the last of a page clear of the tabs. */}
        <main className="mx-auto max-w-[57.75rem] pt-2 pr-[max(1rem,env(safe-area-inset-right,0px))] pb-28 pl-[max(1rem,env(safe-area-inset-left,0px))] nav:px-8 nav:pt-5 nav:pb-14">
          {children}
        </main>
      </div>

      <nav
        aria-label="Main"
        data-slot="tab-bar"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 gap-1 border-t bg-card/80 px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] backdrop-blur-lg backdrop-saturate-150 nav:hidden"
      >
        <Places layout="tabs" />
      </nav>
    </div>
  )
}
