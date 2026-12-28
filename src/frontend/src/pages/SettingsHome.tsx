import { Fragment, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { useStudents } from "@/context/StudentContext"
import { useTheme } from "@/context/ThemeContext"
import { api } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { SETTINGS_GROUPS } from "@/lib/settingsSections"
import { AccentPicker } from "@/components/AccentPicker"
import { Chevron, GROUP, PageHeader, ROW, Screen, Section, Segmented } from "@/components/ui/page"

// What a row of the list currently holds, shown beside its name.
function useCurrentValues() {
  const { activeStudent, students } = useStudents()
  const [values, setValues] = useState<Record<string, string>>({})
  const studentId = activeStudent?.id
  const familyId = activeStudent?.family_id

  useEffect(() => {
    if (!studentId || !familyId) return
    const set = (to: string, value: string) => setValues((v) => ({ ...v, [to]: value }))
    // A value that cannot be read is left out; the row still opens.
    const ignore = () => undefined
    api.families
      .list()
      .then((families) => set("/settings/family", families.find((f) => f.id === familyId)?.name ?? ""))
      .catch(ignore)
    api.schoolYears
      .list(studentId)
      .then((years) => {
        const today = toDateString(new Date())
        set("/settings/school-year", years.find((y) => y.start_date <= today && y.end_date >= today)?.name ?? "")
      })
      .catch(ignore)
    Promise.all([api.settings.get(familyId), api.gradeScales.list(familyId)])
      .then(([settings, scales]) =>
        set("/settings/grading", scales.find((s) => s.id === settings.active_grade_scale_id)?.name ?? ""),
      )
      .catch(ignore)
    api.curricula
      .list(familyId)
      .then((curricula) => set("/settings/library", String(curricula.filter((c) => !c.archived).length)))
      .catch(ignore)
  }, [studentId, familyId])

  return { ...values, "/settings/students": students.length ? String(students.length) : "" }
}

export function SettingsHome() {
  const [version, setVersion] = useState<string | null>(null)
  const { themeChoice, setThemeChoice } = useTheme()
  const values: Record<string, string> = useCurrentValues()

  useEffect(() => {
    api.version
      .get()
      .then((res) => setVersion(res.version))
      .catch(() => setVersion(null))
  }, [])

  const about = version && (
    <Section title="About">
      <div className={GROUP}>
        <p className={`${ROW} justify-between`}>
          <span className="font-semibold">Kayledex</span>
          <span className="text-muted-foreground">
            {version === "dev" ? "Development build" : `Version ${version}`}
          </span>
        </p>
      </div>
    </Section>
  )

  return (
    <Screen>
      <PageHeader title="Settings" sub="Everything else lives one level down" />

      {SETTINGS_GROUPS.map((group) => (
        <Fragment key={group.title ?? group.rows[0].to}>
          {!group.title && about}
          <Section title={group.title}>
            <ul className={GROUP}>
              {group.title === "App" && (
                <>
                  <li className={`${ROW} justify-between`}>
                    <span className="font-semibold">Theme</span>
                    <Segmented
                      label="Theme"
                      value={themeChoice}
                      options={[
                        { value: "auto", label: "Auto" },
                        { value: "light", label: "Light" },
                        { value: "dark", label: "Dark" },
                      ]}
                      onChange={setThemeChoice}
                    />
                  </li>
                  <li className={`${ROW} flex-wrap justify-between`}>
                    <span className="font-semibold">Accent</span>
                    <AccentPicker />
                  </li>
                </>
              )}
              {group.rows.map(({ to, label }) => (
                <li key={to}>
                  <Link to={to} className={`${ROW} hover:bg-muted`}>
                    <span className={`flex-1 font-semibold ${group.title ? "" : "text-destructive"}`}>
                      {label}
                    </span>
                    {values[to] && (
                      <span className="min-w-0 truncate text-muted-foreground">{values[to]}</span>
                    )}
                    <Chevron />
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        </Fragment>
      ))}
    </Screen>
  )
}
