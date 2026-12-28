import { Link } from "react-router-dom"
import { BookOpen, GraduationCap } from "lucide-react"
import { useStudents } from "@/context/StudentContext"
import { useEffect, useState } from "react"
import { api, type SchoolYear } from "@/lib/api"
import { toDateString } from "@/lib/dates"
import { Chevron, Group, PageHeader, ROW, RowText, Screen, Section, Tile } from "@/components/ui/page"
import { Compliance } from "@/pages/Compliance"
import { Courses } from "@/pages/Courses"
import { Reports } from "@/pages/Reports"

const MORE = [
  { to: "/graduation", title: "Graduation plan", detail: "Credits by subject", icon: GraduationCap, color: "#4a78f0" },
  { to: "/reading", title: "Reading log", detail: "Books, with dates and notes", icon: BookOpen, color: "#f0704e" },
]

// State requirements, course records and reports of the student, in one place.
export function Records() {
  const { activeStudent } = useStudents()
  const [year, setYear] = useState<SchoolYear | null>(null)
  const studentId = activeStudent?.id

  useEffect(() => {
    if (!studentId) return
    api.schoolYears.list(studentId).then((years) => {
      const today = toDateString(new Date())
      setYear(years.find((y) => y.start_date <= today && y.end_date >= today) ?? null)
    })
  }, [studentId])

  return (
    <Screen>
      <PageHeader title="Records" sub={year ? `School year ${year.name}` : undefined} />
      <Compliance />
      <Courses />
      <Reports />
      <Section title="More" label="More records">
        <Group>
          {MORE.map(({ to, title, detail, icon: Icon, color }) => (
            <li key={to}>
              <Link to={to} className={`${ROW} hover:bg-muted`}>
                <Tile color={color}>
                  <Icon className="size-4.5" />
                </Tile>
                <RowText title={title} detail={detail} />
                <Chevron />
              </Link>
            </li>
          ))}
        </Group>
      </Section>
    </Screen>
  )
}
