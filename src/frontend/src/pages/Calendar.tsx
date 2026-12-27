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
  fromDateString,
  startOfMonth,
  toDateString,
} from "@/lib/dates"
import {
  SCHOOL_DAY_STATUSES,
  STATUS_LABELS,
  getStatusColor,
  hexToRgba,
} from "@/lib/schoolDayStatus"
import { formatMinutes } from "@/lib/format"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DayDetailDialog } from "@/components/DayDetailDialog"
import { CatchUpDialog } from "@/components/CatchUpDialog"
import { AxolotlBanner } from "@/components/AxolotlBanner"
import { MarkDaysBar } from "@/components/MarkDaysBar"
import { useRangeSelect } from "@/lib/useRangeSelect"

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
  const [marked, setMarked] = useState("")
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

  function changeMonth(next: Date) {
    selection.clear()
    setMarked("")
    setMonth(next)
  }

  async function markDays(status: SchoolDayStatus) {
    if (!activeStudent || !selection.range) return
    const result = await api.schoolDays.markRange({
      student_id: activeStudent.id,
      ...selection.range,
      status,
    })
    const days = result.marked_count === 1 ? "1 day" : `${result.marked_count} days`
    const outside = result.outside_count
      ? ` ${result.outside_count} outside a school year left alone.`
      : ""
    setMarked(`Marked ${days} as ${STATUS_LABELS[status]}.${outside}`)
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
  const selectedSchoolDay = selectedDate ? schoolDayByDate.get(selectedDate) : undefined
  const isCurrentMonth = toDateString(monthStart) === toDateString(startOfMonth(new Date()))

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
              setMarked("")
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
        {marked}
      </p>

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
                  <button
                    key={dateStr}
                    type="button"
                    data-date={dateStr}
                    aria-pressed={selection.isSelected(dateStr) || undefined}
                    onPointerDown={(e) => selection.onPointerDown(dateStr, e)}
                    onClick={(e) => {
                      setMarked("")
                      selection.onClick(dateStr, e.shiftKey)
                    }}
                    onKeyDown={(e) => selection.onKeyDown(dateStr, e)}
                    onContextMenu={(e) => e.preventDefault()}
                    style={color ? { backgroundColor: hexToRgba(color, 0.15) } : undefined}
                    className={`relative flex h-14 select-none flex-col items-center justify-center gap-1 rounded-md border text-sm [-webkit-touch-callout:none] ${
                      selection.isSelected(dateStr)
                        ? "border-primary ring-2 ring-primary"
                        : "border-transparent hover:border-border"
                    } ${!color ? "hover:bg-muted" : ""}`}
                  >
                    {schoolDay?.has_assessment && (
                      <span
                        title="Assignment done"
                        className="absolute right-1 top-1 text-xs leading-none"
                      >
                        📝
                      </span>
                    )}
                    {schoolDay?.has_lesson_completed && (
                      <span
                        title="Lesson completed"
                        className="absolute left-1 top-1 text-xs leading-none"
                      >
                        ✅
                      </span>
                    )}
                    <span>{date.getDate()}</span>
                    {schoolDay &&
                      (schoolDay.total_minutes > 0 ? (
                        <span
                          style={{ backgroundColor: color ?? undefined }}
                          className="rounded px-1 text-[10px] font-medium text-white"
                        >
                          {formatMinutes(schoolDay.total_minutes)}
                        </span>
                      ) : (
                        <span
                          style={{ backgroundColor: color ?? undefined }}
                          className="h-2.5 w-2.5 rounded-full"
                        />
                      ))}
                  </button>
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

      {selectedDate && activeSchoolYear && (
        <DayDetailDialog
          date={selectedDate}
          studentId={activeStudent.id}
          familyId={activeStudent.family_id}
          schoolYearId={activeSchoolYear.id}
          schoolDay={selectedSchoolDay}
          open={selectedDate !== null}
          onOpenChange={(open) => !open && setSelectedDate(null)}
          onChanged={reloadSchoolDays}
        />
      )}
    </div>
  )
}
