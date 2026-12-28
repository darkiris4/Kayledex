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
import { Card } from "@/components/ui/card"
import { PageHeader, Screen, SEGMENT, SEGMENT_ON, SEGMENTED } from "@/components/ui/page"
import { Check, ChevronLeft, ChevronRight, FileCheck } from "lucide-react"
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
  const { activeStudent } = useStudents()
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
  // Activities are dragged to other days only where there is room to see both.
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
  // The day under the month starts on today.
  const shownDate = selectedDate ?? (isCurrentMonth ? toDateString(new Date()) : null)
  const shownSchoolDay = shownDate ? schoolDayByDate.get(shownDate) : undefined

  if (!activeStudent) return null

  const colorOverrides = settings?.calendar_status_colors
  const monthName = month.toLocaleDateString(undefined, { month: "long", year: "numeric" })

  function setMode(next: boolean) {
    selection.clear()
    setNotice("")
    setMarking(next)
  }

  return (
    <Screen>
      <PageHeader
        title="Calendar"
        sub={activeSchoolYear ? `School year ${activeSchoolYear.name}` : undefined}
      />

      <DragArea onDrop={moveActivity}>
        <Screen>
          <Card className="px-4.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Previous month"
                  onClick={() => changeMonth(addMonths(month, -1))}
                >
                  <ChevronLeft className="size-5.5" />
                </Button>
                <h2 className="text-xl font-bold tracking-[-0.01em]">{monthName}</h2>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Next month"
                  onClick={() => changeMonth(addMonths(month, 1))}
                >
                  <ChevronRight className="size-5.5" />
                </Button>
                {!isCurrentMonth && (
                  <Button variant="outline" size="sm" onClick={() => changeMonth(startOfMonth(new Date()))}>
                    Today
                  </Button>
                )}
              </div>
              <div role="group" aria-label="Calendar mode" className={SEGMENTED}>
                <button
                  type="button"
                  aria-pressed={!marking}
                  onClick={() => setMode(false)}
                  className={`${SEGMENT} ${marking ? "" : SEGMENT_ON}`}
                >
                  View
                </button>
                <button
                  type="button"
                  aria-pressed={marking}
                  onClick={() => setMode(true)}
                  className={`${SEGMENT} ${marking ? SEGMENT_ON : ""}`}
                >
                  Mark days
                </button>
              </div>
            </div>

            <p role="status" className="text-sm empty:hidden">
              {notice}
            </p>

            {!activeSchoolYear ? (
              <p className="text-muted-foreground">No school year covers this month.</p>
            ) : (
              <div>
                <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-xs font-semibold text-muted-foreground">
                  {WEEKDAY_LABELS.map((label) => (
                    <div key={label}>
                      <abbr title={label} className="no-underline sm:hidden">
                        {label.charAt(0)}
                      </abbr>
                      <span className="max-sm:hidden">{label}</span>
                    </div>
                  ))}
                </div>
                <div className={`grid grid-cols-7 gap-1 ${marking ? "cursor-crosshair touch-none" : ""}`}>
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
                        shown={!marking && dateStr === shownDate}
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
              </div>
            )}

            {marking && !selection.range && (
              <p className="rounded-[14px] bg-muted p-3 text-muted-foreground">
                Drag across days to mark a break. Tapping the first day and then the last works too.
              </p>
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

            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[12.5px] text-muted-foreground">
              {SCHOOL_DAY_STATUSES.map((status) => (
                <span key={status} className="flex items-center gap-1.5">
                  <span
                    className="size-2.25 rounded-full"
                    style={{ backgroundColor: getStatusColor(status, colorOverrides) }}
                  />
                  {STATUS_LABELS[status]}
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <FileCheck aria-hidden className="size-3" />
                Assignment done
              </span>
              <span className="flex items-center gap-1.5">
                <Check aria-hidden className="size-3 text-good" />
                Lesson completed
              </span>
            </div>
          </Card>

          {!marking && shownDate && activeSchoolYear && (
            <DayDetail
              key={`${activeStudent.id}:${shownDate}`}
              date={shownDate}
              studentId={activeStudent.id}
              familyId={activeStudent.family_id}
              schoolYearId={activeSchoolYear.id}
              schoolDay={shownSchoolDay}
              draggable={wide}
              onChanged={reloadSchoolDays}
              actions={<CatchUpDialog onLogged={reloadSchoolDays} />}
            />
          )}
          {(marking || !shownDate || !activeSchoolYear) && (
            <div>
              <CatchUpDialog onLogged={reloadSchoolDays} />
            </div>
          )}
        </Screen>
      </DragArea>

      <AxolotlBanner schoolDays={schoolDays} isCurrentMonth={isCurrentMonth} />
    </Screen>
  )
}
