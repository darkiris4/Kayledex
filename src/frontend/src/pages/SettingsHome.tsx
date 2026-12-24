import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { api } from "@/lib/api"
import { SETTINGS_GROUPS } from "@/lib/settingsSections"
import { Card } from "@/components/ui/card"

export function BackToSettings() {
  return (
    <Link
      to="/settings"
      className="-mb-2 flex min-h-11 items-center gap-1 self-start pr-2 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      Settings
    </Link>
  )
}

export function SettingsHome() {
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    api.version
      .get()
      .then((res) => setVersion(res.version))
      .catch(() => setVersion(null))
  }, [])

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Settings</h2>

      {SETTINGS_GROUPS.map((group) => (
        <section key={group.title ?? group.rows[0].to} className="flex flex-col gap-1">
          {group.title && (
            <h3 className="px-1 text-sm font-medium text-muted-foreground">{group.title}</h3>
          )}
          <Card className="gap-0 divide-y py-0">
            {group.rows.map(({ to, label, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                className={`flex min-h-12 items-center gap-3 px-4 hover:bg-muted ${
                  group.title ? "" : "text-destructive"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span className="flex-1">{label}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </Card>
        </section>
      ))}

      {version && (
        <p className="text-center text-xs text-muted-foreground">
          Kayledex {version === "dev" ? "development build" : `v${version}`}
        </p>
      )}
    </div>
  )
}
