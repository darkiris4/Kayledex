import { NavLink, Outlet } from "react-router-dom"

const RECORDS_PAGES = [
  { to: "/compliance", label: "State Requirements" },
  { to: "/reports", label: "Reports" },
  { to: "/courses", label: "Courses" },
  { to: "/graduation", label: "Graduation" },
  { to: "/reading", label: "Reading" },
]

// Records holds several pages, switched between at the top of each.
export function RecordsLayout() {
  return (
    <div className="flex flex-col gap-4">
      <nav aria-label="Records" className="flex flex-wrap gap-0.5 self-start rounded-lg bg-muted p-1 sm:gap-1">
        {RECORDS_PAGES.map((page) => (
          <NavLink
            key={page.to}
            to={page.to}
            className={({ isActive }) =>
              `flex min-h-9 pointer-coarse:min-h-11 items-center rounded-md px-1.5 text-[13px] font-medium sm:px-3 sm:text-sm ${
                isActive ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
              }`
            }
          >
            {page.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}
