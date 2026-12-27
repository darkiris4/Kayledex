import type { Page } from "@playwright/test"
import { mouseDrag, touchDrag, touchDragTo } from "./drag"
import { closeDay, dayDetail, daysFromToday, expect, openSection, test } from "./helpers"

test.describe.configure({ mode: "serial" })

// Last month is used, which leaves the days the other tests rely on alone.
const lastMonth = daysFromToday(-Number(daysFromToday(0).slice(8))).slice(0, 8)
const date = (day: number) => `${lastMonth}${String(day).padStart(2, "0")}`

const cell = (page: Page, day: number) => page.locator(`[data-date="${date(day)}"]`)
const bar = (page: Page) => page.getByRole("region", { name: "Mark selected days" })
const dialog = (page: Page) => page.getByRole("dialog")

async function open(page: Page) {
  await page.goto("/")
  await openSection(page, "Calendar")
  await page.getByRole("button", { name: "← Prev" }).click()
  await expect(cell(page, 1)).toBeVisible()
}

async function mark(page: Page, status: string, count: number) {
  await bar(page).getByRole("button", { name: status, exact: true }).click()
  await expect(page.getByRole("status").filter({ hasText: "Marked" })).toHaveText(
    `Marked ${count} days as ${status}.`,
  )
  await expect(bar(page)).toBeHidden()
}

async function expectStatus(page: Page, day: number, status: string) {
  await cell(page, day).click()
  const detail = dayDetail(page, date(day))
  await expect(detail.getByRole("combobox", { name: "Day status" })).toHaveText(status)
  await closeDay(page, date(day))
}

test("dragging across days marks them at once", async ({ page, isMobile }) => {
  await open(page)

  const drag = isMobile ? touchDragTo : mouseDrag
  await drag(page, cell(page, 6), cell(page, 10))
  await expect(bar(page)).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
  await mark(page, "Vacation", 5)

  for (const day of [6, 8, 10]) await expectStatus(page, day, "Vacation")
})

test("shift with arrow keys or a click selects a run of days", async ({ page }) => {
  await open(page)

  await cell(page, 13).focus()
  await page.keyboard.press("Shift+ArrowRight")
  await page.keyboard.press("Shift+ArrowRight")
  await expect(cell(page, 14)).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Escape")
  await expect(bar(page)).toBeHidden()

  await page.keyboard.press("Shift+ArrowLeft")
  await mark(page, "Sick", 2)
  await expectStatus(page, 14, "Sick")

  await expectStatus(page, 16, "Set status")
  await cell(page, 17).click({ modifiers: ["Shift"] })
  await mark(page, "Holiday", 2)
})

test("days are marked by tapping the first and the last", async ({ page }) => {
  await open(page)

  await page.getByRole("button", { name: "Mark days" }).click()
  await cell(page, 20).click()
  await cell(page, 22).click()
  await expect(dialog(page)).toHaveCount(0)
  await mark(page, "Field Trip", 3)

  // Marking is over, so a tap opens the day again.
  await expectStatus(page, 21, "Field Trip")
})

test("releasing outside the grid cancels", async ({ page, isMobile }) => {
  await open(page)

  const outside = page.getByRole("heading", { level: 2 })
  if (isMobile) {
    await touchDrag(page, cell(page, 6), outside, 450)
  } else {
    await mouseDrag(page, cell(page, 6), cell(page, 8))
    await page.getByRole("button", { name: "Cancel" }).click()
    await mouseDrag(page, cell(page, 6), outside)
  }
  await expect(bar(page)).toBeHidden()
  await expect(dialog(page)).toHaveCount(0)
})

test("a swipe across the calendar selects nothing", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch screens only")
  await page.setViewportSize({ width: 390, height: 500 })
  await open(page)

  const day = cell(page, 15)
  await day.scrollIntoViewIfNeeded()
  const before = await page.evaluate(() => window.scrollY)
  const box = (await day.boundingBox())!
  await touchDrag(page, day, { x: box.x + box.width / 2, y: box.y - 150 }, 0)

  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 30)
  await expect(bar(page)).toBeHidden()
})

test("an activity moves to another date with its notes", async ({ page }) => {
  await open(page)

  await cell(page, 23).click()
  await dayDetail(page, date(23)).getByRole("button", { name: "+ Log Activity" }).click()
  const log = page.getByRole("dialog", { name: /^Log School/ })
  await log.getByRole("combobox", { name: "Subject" }).click()
  await page.getByRole("option", { name: "Fine Arts", exact: true }).click()
  await log.getByLabel("Activity").fill("Watercolours")
  await log.getByLabel("Notes").fill("Painted the garden")
  await log.getByRole("button", { name: "Save" }).click()
  await expect(log).toBeHidden()

  await page.getByRole("button", { name: "Actions for Watercolours" }).click()
  await page.getByRole("menuitem", { name: "Move to date…" }).click()
  const move = page.getByRole("dialog", { name: "Move Watercolours" })
  await move.getByLabel("Move to date").fill(date(24))
  await move.getByRole("button", { name: "Move", exact: true }).click()
  await expect(move).toBeHidden()
  await expect(page.getByText("Watercolours")).toHaveCount(0)
  await closeDay(page, date(23))

  await cell(page, 24).click()
  await page.getByRole("button", { name: "Actions for Watercolours" }).click()
  await page.getByRole("menuitem", { name: "Edit" }).click()
  await expect(page.getByLabel("Notes")).toHaveValue("Painted the garden")
})

test("an activity is dragged from the day panel to another day", async ({ page, isMobile }) => {
  test.skip(isMobile, "the panel is beside the month on wide screens only")
  await open(page)

  await cell(page, 24).click()
  await mouseDrag(page, page.getByRole("button", { name: "Drag Watercolours" }), cell(page, 25))
  await expect(page.getByRole("status").filter({ hasText: "Moved to" })).toBeVisible()
  await expect(dayDetail(page, date(24)).getByText("Watercolours")).toHaveCount(0)

  await cell(page, 25).click()
  const panel = dayDetail(page, date(25))
  await expect(panel.getByText("Watercolours")).toBeVisible()

  // With the keyboard, the arrow keys walk the days of the month.
  await page.getByRole("button", { name: "Drag Watercolours" }).focus()
  await page.keyboard.press("Space")
  await page.keyboard.press("ArrowLeft")
  await expect(page.getByText(/^Watercolours is over \w+day, /)).toBeAttached()
  const first = await page.getByText(/^Watercolours is over /).textContent()
  await page.keyboard.press("ArrowLeft")
  await expect(page.getByText(/^Watercolours is over /)).not.toHaveText(first!)
  const reached = (await page.getByText(/^Watercolours is over /).textContent())!
  await page.keyboard.press("Space")
  const day = reached.replace("Watercolours is over ", "")
  await expect(page.getByRole("status").filter({ hasText: `Moved to ${day}` })).toBeVisible()
  await expect(panel.getByText("Watercolours")).toHaveCount(0)
})
