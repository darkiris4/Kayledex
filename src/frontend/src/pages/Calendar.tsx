import { useCallback, useEffect, useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"
import { useStudents } from "@/context/StudentContext"
import {
  api,
  type Settings as SettingsType,
  type SchoolDayStatus,
  type SchoolDaySummary,
  type SchoolYear,
} from "@/lib/api"
import {
  addMonths,
  endOfMonth,
  formatDay,
  fromDateString,
  startOfMonth,
  toDateString,
} from "@/lib/dates"
import {
  SCHOOL_DAY_STATUSES,
  STATUS_LABELS,
  getStatusColor,
} from "@/lib/schoolDayStatus"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DayCell } from "@/components/DayCell"
import { DayDetail } from "@/components/DayDetail"
import { CatchUpDialog } from "@/components/CatchUpDialog"
import { AxolotlBanner } from "@/components/AxolotlBanner"
import { MarkDaysBar } from "@/components/MarkDaysBar"
import { DragArea } from "@/lib/drag"
import { useMediaQuery } from "@/lib/useMediaQuery"
import { useRangeSelect } from "@/lib/useRangeSelect"
import { useOnDeleted } from "@/lib/undo"

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

export function Calendar() {
  const { students, activeStudent, setActiveStudentId } = useStudents()
  // A link to a day opens the calendar on it.
  const [linked] = useState(useSearchParams()[0].get("date"))
  const [month, setMonth] = useState(() =>
    startOfMonth(linked ? fromDateString(linked) : new Date()),
  )
  const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([])
  const [schoolDays, setSchoolDays] = useState<SchoolDaySummary[]>([])
  const [selectedDate, setSelectedDate] = useState<string | null>(linked)
  const [settings, setSettings] = useState<SettingsType | null>(null)
  // While marking days, taps pick the ends of a run instead of opening a day.
  const [marking, setMarking] = useState(false)
  // What the last change to several days, or to an activity's day, did.
  const [notice, setNotice] = useState("")
  // Wide screens show the chosen day beside the month; narrow ones open it over it.
  const wide = useMediaQuery("(min-width: 64rem)")
  const selection = useRangeSelect(marking, setSelectedDate)

  useEffect(() => {
    if (!activeStudent) return
    api.schoolYears.list(activeStudent.id).then(setSchoolYears)
    api.settings.get(activeStudent.family_id).then(setSettings)
  }, [activeStudent])

  const monthStart = startOfMonth(month)
  const monthEnd = endOfMonth(month)

  const activeSchoolYear = useMemo(
    () =>
      schoolYears.find(
        (sy) => sy.start_date <= toDateString(monthEnd) && sy.end_date >= toDateString(monthStart),
      ),
    [schoolYears, monthStart, monthEnd],
  )

  const reloadSchoolDays = useCallback(() => {
    if (!activeSchoolYear) {
      setSchoolDays([])
      return
    }
    api.schoolDays
      .summary({
        school_year_id: activeSchoolYear.id,
        start: toDateString(monthStart),
        end: toDateString(monthEnd),
      })
      .then(setSchoolDays)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSchoolYear, month])

  useEffect(() => {
    reloadSchoolDays()
  }, [reloadSchoolDays])

  useOnDeleted(reloadSchoolDays)

  // Days selected for one student are never marked, or shown, for another.
  const [shownStudent, setShownStudent] = useState(activeStudent?.id)
  if (shownStudent !== activeStudent?.id) {
    setShownStudent(activeStudent?.id)
    selection.clear()
    setMarking(false)
    setNotice("")
    setSchoolYears([])
    setSchoolDays([])
  }

  function changeMonth(next: Date) {
    selection.clear()
    setNotice("")
    setSelectedDate(null)
    setMonth(next)
  }

  // An activity from the day panel, dropped on a day of the month.
  async function moveActivity(sourceId: string, targetId: string | null) {
    const to = targetId?.split(":")[1]
    if (!to || to === shownDate) return
    try {
      await api.instructionRecords.update(sourceId.split(":")[1], { date: to })
      setNotice(`Moved to ${formatDay(to)}.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to move")
    }
    reloadSchoolDays()
  }

  async function markDays(status: SchoolDayStatus) {
    if (!activeStudent || !selection.range) return
    let result
    try {
      result = await api.schoolDays.markRange({
        student_id: activeStudent.id,
        ...selection.range,
        status,
      })
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to mark the days")
      return
    }
    const days = result.marked_count === 1 ? "1 day" : `${result.marked_count} days`
    const outside = result.outside_count
      ? ` ${result.outside_count} outside a school year left alone.`
      : ""
    setNotice(`Marked ${days} as ${STATUS_LABELS[status]}.${outside}`)
    selection.clear()
    setMarking(false)
    reloadSchoolDays()
  }

  const daysInMonth = monthEnd.getDate()
  const leadingBlanks = monthStart.getDay()
  const cells: (Date | null)[] = [
    ...Array(leadingBlanks).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1)),
  ]

  const schoolDayByDate = new Map(schoolDays.map((d) => [d.date, d]))
  const isCurrentMonth = toDateString(monthStart) === toDateString(startOfMonth(new Date()))
  // The panel starts on today.
  const shownDate = selectedDate ?? (wide && isCurrentMonth ? toDateString(new Date()) : null)
  const shownSchoolDay = shownDate ? schoolDayByDate.get(shownDate) : undefined

  if (!activeStudent) return null

  const colorOverrides = settings?.calendar_status_colors

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-semibold">
            {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          </h2>
          {students.length > 1 && (
            <Select value={activeStudent.id} onValueChange={setActiveStudentId}>
              <SelectTrigger aria-label="Filter by student" className="w-[110px] sm:w-[180px]">
                <SelectValue placeholder="Select student" />
              </SelectTrigger>
              <SelectContent>
                {students.map((student) => (
                  <SelectItem key={student.id} value={student.id}>
                    {student.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <CatchUpDialog onLogged={reloadSchoolDays} />
          <Button
            variant={marking ? "default" : "outline"}
            size="sm"
            aria-pressed={marking}
            onClick={() => {
              selection.clear()
              setNotice("")
              setMarking(!marking)
            }}
          >
            Mark days
          </Button>
          <Button variant="outline" size="sm" onClick={() => changeMonth(addMonths(month, -1))}>
            ← Prev
          </Button>
          <Button variant="outline" size="sm" onClick={() => changeMonth(startOfMonth(new Date()))}>
            Today
          </Button>
          <Button variant="outline" size="sm" onClick={() => changeMonth(addMonths(month, 1))}>
            Next →
          </Button>
        </div>
      </div>

      {marking && !selection.range && (
        <p className="text-sm text-muted-foreground">
          Tap the first day and then the last, or drag across them.
        </p>
      )}
      <p role="status" className="text-sm empty:hidden">
        {notice}
      </p>

      <DragArea onDrop={moveActivity}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {!activeSchoolYear ? (
              <p className="text-muted-foreground">No school year covers this month.</p>
            ) : (
              <Card>
                <CardContent className="pt-4">
                  <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-muted-foreground">
                    {WEEKDAY_LABELS.map((label) => (
                      <div key={label}>{label}</div>
                    ))}
                  </div>
                  <div className={`mt-1 grid grid-cols-7 gap-1 ${marking ? "touch-none" : ""}`}>
                    {cells.map((date, i) => {
                      if (!date) return <div key={`blank-${i}`} />
                      const dateStr = toDateString(date)
                      const schoolDay = schoolDayByDate.get(dateStr)
                      const color = schoolDay ? getStatusColor(schoolDay.status, colorOverrides) : null
                      return (
                        <DayCell
                          key={dateStr}
                          date={dateStr}
                          schoolDay={schoolDay}
                          statusColor={color}
                          selected={selection.isSelected(dateStr)}
                          shown={wide && dateStr === shownDate}
                          onPointerDown={(e) => selection.onPointerDown(dateStr, e)}
                          onClick={(e) => {
                            setNotice("")
                            selection.onClick(dateStr, e.shiftKey)
                          }}
                          onKeyDown={(e) => selection.onKeyDown(dateStr, e)}
                          onContextMenu={(e) => e.preventDefault()}
                        />
                      )
                    })}
                  </div>
                </CardContent>
              </Card>
            )}

            {selection.range && activeSchoolYear && (
              <MarkDaysBar
                range={selection.range}
                schoolDays={schoolDays}
                colors={colorOverrides}
                onMark={markDays}
                onCancel={selection.clear}
              />
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
              {SCHOOL_DAY_STATUSES.map((status) => (
                <span key={status} className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: getStatusColor(status, colorOverrides) }}
                  />
                  {STATUS_LABELS[status]}
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <span className="text-xs leading-none">📝</span>
                Assignment done
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-xs leading-none">✅</span>
                Lesson completed
              </span>
            </div>

            <AxolotlBanner schoolDays={schoolDays} isCurrentMonth={isCurrentMonth} />
          </div>

          {wide && !shownDate && activeSchoolYear && (
            <p className="w-80 shrink-0 text-sm text-muted-foreground">Choose a day to see it.</p>
          )}
          {shownDate && activeSchoolYear && (
            <div
              className={
                wide ? "sticky top-4 max-h-[calc(100dvh-2rem)] w-80 shrink-0 overflow-y-auto p-px" : ""
              }
            >
              <DayDetail
                key={`${activeStudent.id}:${shownDate}`}
                date={shownDate}
                studentId={activeStudent.id}
                familyId={activeStudent.family_id}
                schoolYearId={activeSchoolYear.id}
                schoolDay={shownSchoolDay}
                panel={wide}
                onClose={() => setSelectedDate(null)}
                onChanged={reloadSchoolDays}
              />
            </div>
          )}
        </div>
      </DragArea>
    </div>
  )
}
