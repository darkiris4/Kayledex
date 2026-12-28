import { dayDetail, daysFromToday, expect, input, openSection, pick, test } from "./helpers"

// Builds on the routine and curricula of the earlier files.
test("the Today page shows the day's progress and what is waiting", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("img", { name: "2 of 3 routine items logged" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Catch Up" })).toBeVisible()

  // Work to do in a curriculum under way is listed, and opens its page.
  await openSection(page, "Learning")
  await page.getByRole("button", { name: "Curriculum", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await pick(dialog, "Subject", "Mathematics")
  await input(dialog, "Name").fill("Geometry")
  await dialog.getByLabel("Number of lessons").fill("5")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole("main").getByRole("link", { name: /^Geometry/ }).click()
  await page.getByRole("button", { name: "Assignment", exact: true }).click()
  await input(dialog, "Name").fill("Angles")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await openSection(page, "Today")
  const waiting = page.getByRole("region", { name: "Worth a look" })
  await waiting.getByRole("link", { name: /^Angles To do · Geometry/ }).click()
  await expect(page.getByRole("heading", { name: "Geometry", level: 1 })).toBeVisible()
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
  await expect(
    page.getByRole("region", { name: "Logged today" }).getByText("Yesterday's work"),
  ).toBeVisible()

  await page
    .getByRole("region", { name: "Recent days" })
    .locator(`a[href$="date=${yesterday}"]`)
    .click()
  await expect(dayDetail(page, yesterday).getByText("Yesterday's work")).toBeVisible()
})

test("the routine marks what is on now and what comes next", async ({ page }) => {
  const students = await (await page.request.get("/api/students")).json()
  // A subject of its own has nothing logged today, so neither item counts as done.
  const added = await page.request.post("/api/subjects", {
    data: { family_id: students[0].family_id, name: "Music" },
  })
  expect(added.status()).toBe(201)
  const subject = await added.json()
  const created: string[] = []
  for (const [activity, start_time] of [
    ["Morning block", "10:20"],
    ["Midday block", "12:00"],
  ]) {
    const response = await page.request.post("/api/routine/items", {
      data: {
        student_id: students[0].id,
        subject_id: subject.id,
        activity_description: activity,
        duration_minutes: 30,
        start_time,
        weekdays: [0, 1, 2, 3, 4, 5, 6],
      },
    })
    expect(response.status()).toBe(201)
    created.push((await response.json()).id)
  }

  await page.clock.setFixedTime(new Date(`${daysFromToday(0)}T10:35:00Z`))
  await page.goto("/")
  const rows = page.getByRole("region", { name: "Routine" }).getByRole("listitem")
  await expect(rows.filter({ hasText: "Morning block" }).getByText("Now", { exact: true })).toBeVisible()
  await expect(rows.filter({ hasText: "Midday block" }).getByText("Next", { exact: true })).toBeVisible()

  for (const id of created) await page.request.delete(`/api/routine/items/${id}`)
  await page.request.delete(`/api/subjects/${subject.id}`)
})
