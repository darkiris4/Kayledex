import { daysFromToday, expect, openSection, test } from "./helpers"

// Builds on the routine and curricula of the earlier files.
test("the Today page shows the day's progress and what is waiting", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("img", { name: "2 of 3 routine items logged" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Catch Up" })).toBeVisible()

  // Work to do in a curriculum under way is listed, and opens its page.
  await openSection(page, "Learning")
  await page.getByRole("button", { name: "+ Add Curriculum" }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByText("Subject", { exact: true }).locator("..").getByRole("combobox").click()
  await page.getByRole("option", { name: "Mathematics", exact: true }).click()
  await dialog.getByText("Name", { exact: true }).locator("..").locator("input").fill("Geometry")
  await dialog.getByLabel("Number of lessons").fill("5")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole("main").getByRole("link", { name: /^Geometry/ }).click()
  await page.getByRole("button", { name: "+ Add Assignment" }).click()
  await dialog.getByText("Name", { exact: true }).locator("..").locator("input").fill("Angles")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await openSection(page, "Today")
  const waiting = page.getByRole("region", { name: "Worth a look" })
  await waiting.getByRole("link", { name: /^Angles To do · Geometry/ }).click()
  await expect(page.getByRole("heading", { name: "Geometry", level: 2 })).toBeVisible()
})

test("a recent day can be repeated and opens on the calendar", async ({ page }) => {
  await page.goto("/")
  const yesterday = daysFromToday(-1)
  const students = await (await page.request.get("/api/students")).json()
  const subjects = await (await page.request.get("/api/subjects")).json()
  const logged = await page.request.post("/api/quick-log", {
    data: {
      student_id: students[0].id,
      subject_id: subjects[0].id,
      date: yesterday,
      activity_description: "Yesterday's work",
    },
  })
  expect(logged.status()).toBe(201)

  await openSection(page, "Today")
  const routine = page.getByRole("region", { name: "Routine" })
  await routine.getByRole("button", { name: "Repeat yesterday" }).click()
  await expect(routine.getByRole("button", { name: "Repeat yesterday" })).toBeHidden()
  await expect(page.getByText(/✓ .* — Yesterday's work/)).toBeVisible()

  await page.getByRole("region", { name: "Recent days" }).getByRole("link").first().click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText("Yesterday's work")).toBeVisible()
})
