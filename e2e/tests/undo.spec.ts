import type { Page } from "@playwright/test"
import { touchDrag } from "./drag"
import { dayDetail, daysFromToday, expect, openSection, rowAction, test } from "./helpers"

test.describe.configure({ mode: "serial" })

// A day two months back, which the other tests leave alone.
const day = daysFromToday(-62)
const ACTIVITY = "Nature walk"

async function openDay(page: Page) {
  await page.goto(`/calendar?date=${day}`)
  await expect(dayDetail(page, day)).toBeVisible()
}

async function deletions(page: Page) {
  const sent: string[] = []
  page.on("request", (request) => {
    if (request.method() === "DELETE") sent.push(request.url())
  })
  return sent
}

test("a removed activity can be brought back before anything is deleted", async ({ page }) => {
  const students = await (await page.request.get("/api/students")).json()
  const subjects = await (await page.request.get("/api/subjects")).json()
  const logged = await page.request.post("/api/quick-log", {
    data: {
      student_id: students[0].id,
      subject_id: subjects[0].id,
      date: day,
      activity_description: ACTIVITY,
    },
  })
  expect(logged.status()).toBe(201)

  const sent = await deletions(page)
  await openDay(page)
  await rowAction(page, ACTIVITY, "Remove")
  await expect(dayDetail(page, day).getByText(ACTIVITY)).toBeHidden()

  await page.getByRole("button", { name: "Undo" }).click()
  await expect(dayDetail(page, day).getByText(ACTIVITY)).toBeVisible()
  await expect(page.getByRole("button", { name: "Undo" })).toBeHidden()
  expect(sent).toEqual([])
})

test("a removal that is left alone is carried out", async ({ page }) => {
  await openDay(page)
  const deleted = page.waitForResponse(
    (response) => response.request().method() === "DELETE",
    { timeout: 15_000 },
  )
  await rowAction(page, ACTIVITY, "Remove")
  await expect(dayDetail(page, day).getByText(ACTIVITY)).toBeHidden()
  // Off the notice, which keeps the deletion waiting while it is pointed at.
  await page.mouse.move(0, 0)

  expect((await deleted).status()).toBe(204)
  await openDay(page)
  await expect(dayDetail(page, day).getByText(ACTIVITY)).toHaveCount(0)
})

test("leaving the page sends a removal that is still waiting", async ({ page }) => {
  const students = await (await page.request.get("/api/students")).json()
  const subjects = await (await page.request.get("/api/subjects")).json()
  const logged = await page.request.post("/api/quick-log", {
    data: {
      student_id: students[0].id,
      subject_id: subjects[0].id,
      date: day,
      activity_description: "Bird count",
    },
  })
  const { id } = await logged.json()

  await openDay(page)
  await rowAction(page, "Bird count", "Remove")
  await page.reload()

  await expect
    .poll(async () => (await page.request.get(`/api/instruction-records/${id}`)).status())
    .toBe(404)
})

test("a sheet is dismissed by pulling its handle down", async ({ page, isMobile }) => {
  test.skip(!isMobile, "dialogs are sheets on phones only")
  await openDay(page)
  await dayDetail(page, day).getByRole("button", { name: "Log time" }).click()
  const sheet = page.getByRole("dialog", { name: "Log time" })

  // The handle is measured once the sheet has slid into place.
  await expect(sheet).toBeVisible()
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const handle = page.locator('[data-slot="sheet-handle"]')
  const box = (await handle.boundingBox())!
  const x = box.x + box.width / 2
  // A short pull lets the sheet fall back.
  await touchDrag(page, handle, { x, y: box.y + 40 }, 0)
  await expect(sheet).toBeVisible()

  await touchDrag(page, handle, { x, y: box.y + 300 }, 0)
  await expect(sheet).toBeHidden()
})

test("the navigation stays in place and motion stops when asked to", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: isMobile ? 390 : 1280, height: 400 })
  await page.goto("/")
  await openSection(page, "Calendar")
  await expect(page.locator("[data-date]").first()).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 250))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100)

  if (isMobile) {
    const tabs = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!
    expect(Math.round(tabs.y + tabs.height)).toBe(400)
  } else {
    expect((await page.getByRole("complementary").boundingBox())!.y).toBe(0)
  }
  const duration = await page
    .getByRole("button", { name: "Mark days" })
    .evaluate((button) => parseFloat(getComputedStyle(button).transitionDuration))
  expect(duration).toBeLessThan(0.001)
})
