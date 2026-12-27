import { useEffect, useState } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { ChevronRight } from "lucide-react"
import { useStudents } from "@/context/StudentContext"
import { api, type SearchGroup, type SearchHit, type SearchKind } from "@/lib/api"
import { fromDateString } from "@/lib/dates"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const TITLES: Record<SearchKind, string> = {
  activities: "Activities",
  days: "Day notes",
  assignments: "Assignments",
  lessons: "Lessons",
  notes: "Subject notes",
  books: "Reading log",
  curricula: "Curricula",
  library: "In the library, not started",
}
const ALL = "all"

// With the year, since results can be from any school year.
function dated(value: string): string {
  return fromDateString(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

// Activities and day notes are read on their day, everything else on its curriculum.
function destination(kind: SearchKind, hit: SearchHit): string {
  if (kind === "activities" || kind === "days") return `/calendar?date=${hit.date}`
  if (kind === "books") return "/reading"
  return hit.enrollment_id ? `/academics/${hit.enrollment_id}` : "/academics"
}

export function Search() {
  const { students, activeStudent, setActiveStudentId } = useStudents()
  // Kept in the address, so that going back from a result finds the list as it was.
  const [params, setParams] = useSearchParams()
  const q = params.get("q") ?? ""
  const student = params.get("student") ?? ALL
  const start = params.get("from") ?? ""
  const end = params.get("to") ?? ""
  const [groups, setGroups] = useState<SearchGroup[] | null>(null)
  const familyId = activeStudent?.family_id
  const family = students.filter((s) => s.family_id === familyId)

  function set(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  useEffect(() => {
    let current = true
    // Waits for a pause in the typing.
    const timer = setTimeout(() => {
      if (!familyId || !q.trim()) {
        setGroups(null)
        return
      }
      api
        .search({
          family_id: familyId,
          q,
          ...(student !== ALL && { student_id: student }),
          ...(start && { start }),
          ...(end && { end }),
        })
        .then((res) => current && setGroups(res.groups))
        .catch(() => current && setGroups(null))
    }, 250)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [familyId, q, student, start, end])

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">Search</h2>
      <Input
        type="search"
        aria-label="Search records"
        placeholder="When did we cover fractions?"
        autoFocus
        maxLength={200}
        value={q}
        onChange={(e) => set("q", e.target.value)}
      />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {family.length > 1 && (
          <div className="col-span-2 flex flex-col gap-1 sm:col-span-1">
            <Label htmlFor="search-student">Student</Label>
            <Select value={student} onValueChange={(v) => set("student", v === ALL ? "" : v)}>
              <SelectTrigger id="search-student" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All students</SelectItem>
                {family.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="search-from">From</Label>
          <Input id="search-from" type="date" value={start} onChange={(e) => set("from", e.target.value)} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="search-to">To</Label>
          <Input id="search-to" type="date" value={end} onChange={(e) => set("to", e.target.value)} />
        </div>
      </div>

      {groups?.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          Nothing holds every word of that
          {start || end || student !== ALL ? " with these filters" : ""}.
        </p>
      )}

      {groups?.map((group) => (
        <Card key={group.kind} role="region" aria-label={TITLES[group.kind]}>
          <CardHeader>
            <CardTitle className="text-base">{TITLES[group.kind]}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {group.results.map((hit) => (
                <li key={hit.id}>
                  <Link
                    to={destination(group.kind, hit)}
                    // The calendar and curriculum pages show the student in view.
                    onClick={() => hit.student_id && setActiveStudentId(hit.student_id)}
                    className="flex min-h-11 items-center gap-2 py-2 hover:bg-muted"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-medium">{hit.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[
                          hit.date && dated(hit.date),
                          family.length > 1 && hit.student_name,
                          hit.subject !== hit.title && hit.subject,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {hit.text && (
                        <span className="line-clamp-2 break-words text-xs text-muted-foreground">
                          {hit.text}
                        </span>
                      )}
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
            {group.more && (
              <p className="pt-2 text-xs text-muted-foreground">
                Only the first {group.results.length} are listed. Add a word or a date to narrow
                them.
              </p>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
