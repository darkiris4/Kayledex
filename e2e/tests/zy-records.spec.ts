import { readFile, writeFile } from "node:fs/promises"
import type { Page, TestInfo } from "@playwright/test"
import { choose, daysFromToday, expect, openSection, rowAction, test } from "./helpers"

// Runs late, on a curriculum of its own, so that the other flows see none of it.
test.describe.configure({ mode: "serial" })

const CURRICULUM = "Algebra Basics"
const COURSE = "Algebra I"

async function create<T = { id: string }>(page: Page, url: string, data: object): Promise<T> {
  const response = await page.request.post(url, { data })
  expect(response.ok(), await response.text()).toBeTruthy()
  return response.json()
}

async function snapshot(page: Page, testInfo: TestInfo, name: string) {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
}

// Saves what a link downloads beside the screenshots and gives its first bytes.
async function download(page: Page, testInfo: TestInfo, url: string, name: string) {
  const response = await page.request.get(url)
  expect(response.status()).toBe(200)
  const file = testInfo.outputPath(name)
  await writeFile(file, await response.body())
  return (await readFile(file)).subarray(0, 4).toString()
}

test("a course record is finalised, warns of changes and is finalised again", async ({
  page,
}, testInfo) => {
  const [student] = await (await page.request.get("/api/students")).json()
  const subjects = await (await page.request.get("/api/subjects")).json()
  const math = subjects.find((s: { name: string }) => s.name === "Mathematics")
  const entry = await create(page, "/api/curricula", {
    family_id: student.family_id,
    subject_id: math.id,
    name: CURRICULUM,
    grade_level: "9th",
    description: "Linear equations, inequalities and graphs.",
    lesson_count: 2,
  })
  const enrollment = await create(page, "/api/enrollments", {
    student_id: student.id,
    curriculum_id: entry.id,
    started_date: daysFromToday(-60),
  })
  const work = await create(page, "/api/assessments", {
    student_id: student.id,
    enrollment_id: enrollment.id,
    name: "Unit test",
    type: "test",
    status: "done",
    date: daysFromToday(-3),
    points_earned: 88,
    points_possible: 100,
  })
  await create(page, `/api/enrollments/${enrollment.id}/lessons/complete-through`, { number: 2 })
  await create(page, `/api/enrollments/${enrollment.id}/review/complete`, {})
  await create(page, "/api/course-records", { enrollment_id: enrollment.id, title: COURSE })

  await page.goto("/courses")
  await rowAction(page, COURSE, "Finalise…")
  let dialog = page.getByRole("dialog", { name: `Finalise: ${COURSE}` })
  await dialog.getByLabel("Credit (optional)").fill("1")
  await expect(dialog.getByRole("checkbox", { name: "Credit earned" })).toBeChecked()
  await snapshot(page, testInfo, "finalise-dialog")
  await dialog.getByRole("button", { name: "Finalise" }).click()
  await expect(dialog).toBeHidden()

  const row = page.getByRole("listitem").filter({ hasText: CURRICULUM })
  await expect(row).toContainText("grade 88% (B)")
  await expect(row).toContainText("1 credit")
  await expect(row.getByText("Official", { exact: true })).toBeVisible()
  await expect(row.getByText("Changed since finalised")).toHaveCount(0)

  const changed = await page.request.patch(`/api/assessments/${work.id}`, {
    data: { points_earned: 95 },
  })
  expect(changed.status()).toBe(200)
  await page.reload()
  await expect(row.getByText("Changed since finalised")).toBeVisible()
  await expect(row).toContainText("grade 88% (B)")
  await snapshot(page, testInfo, "courses-changed")

  await rowAction(page, COURSE, "Finalise again…")
  dialog = page.getByRole("dialog", { name: `Finalise: ${COURSE}` })
  await expect(dialog.getByLabel("Credit (optional)")).toHaveValue("1")
  await dialog.getByRole("button", { name: "Finalise" }).click()
  await expect(dialog).toBeHidden()
  await expect(row).toContainText("grade 95% (A)")
  await expect(row.getByText("Changed since finalised")).toHaveCount(0)

  await rowAction(page, COURSE, "Finalised versions")
  dialog = page.getByRole("dialog", { name: `Finalised versions: ${COURSE}` })
  await expect(dialog.getByRole("listitem")).toHaveCount(2)
  await snapshot(page, testInfo, "record-versions")
})

test("a report card is archived and downloaded", async ({ page }, testInfo) => {
  await page.goto("/")
  await openSection(page, "Records")
  await page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ hasText: "Report card" })
    .getByRole("button", { name: "Archive PDF" })
    .click()

  const archived = page.getByRole("region", { name: "Archived reports" })
  await expect(archived.getByText(/^SHA-256 [0-9a-f]{64}$/)).toBeVisible()
  await snapshot(page, testInfo, "reports-archived")
  const url = await archived.getByRole("link", { name: "Download" }).getAttribute("href")
  expect(await download(page, testInfo, url!, "archived-report-card.pdf")).toBe("%PDF")
})

test("hours stand against the credit, and a period gets a progress report", async ({
  page,
}, testInfo) => {
  await page.goto("/")
  await openSection(page, "Learning")
  const enrollments = await (
    await page.request.get(
      `/api/enrollments?student_id=${(await (await page.request.get("/api/students")).json())[0].id}`,
    )
  ).json()
  const enrollment = enrollments.find((e: { name: string }) => e.name === CURRICULUM)
  await page.goto(`/academics/${enrollment.id}`)
  await expect(page.getByText("0h of 120h toward 1 credit")).toBeVisible()
  await snapshot(page, testInfo, "curriculum-credit")

  // Without a period, Reports offers none.
  await page.goto("/reports")
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible()
  await expect(page.getByRole("region", { name: "Progress report for a period" })).toHaveCount(0)

  await page.goto("/settings/reporting-periods")
  await page.getByRole("button", { name: "+ Add Period" }).click()
  const dialog = page.getByRole("dialog", { name: "New reporting period" })
  await dialog.getByLabel("Name").fill("Last two months")
  await dialog.getByLabel("Starts").fill(daysFromToday(-60))
  await dialog.getByLabel("Ends").fill(daysFromToday(0))
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await snapshot(page, testInfo, "settings-periods")

  await page.goto("/reports")
  const card = page.getByRole("region", { name: "Progress report for a period" })
  const url = await card.getByRole("link", { name: "Download PDF" }).getAttribute("href")
  expect(await download(page, testInfo, url!, "progress-report.pdf")).toBe("%PDF")
  await card.getByRole("button", { name: "Archive PDF" }).click()
  await expect(page.getByText("Progress Report, Last two months")).toBeVisible()
  await snapshot(page, testInfo, "reports-period")

  await page.goto("/settings/grading")
  await expect(page.getByLabel("Hours per credit")).toHaveValue("120")
  await snapshot(page, testInfo, "settings-grading")
})

test("the transcript lists the official records and can be archived", async ({
  page,
}, testInfo) => {
  await page.goto("/courses")
  page.once("dialog", (prompt) => prompt.accept("Freshman year"))
  await rowAction(page, COURSE, "Transcript year…")
  await expect(page.getByText(/listed under Freshman year/)).toBeVisible()

  // The level is part of the finalised record.
  await rowAction(page, COURSE, "Finalise again…")
  const dialog = page.getByRole("dialog", { name: `Finalise: ${COURSE}` })
  await choose(page, dialog.getByRole("combobox", { name: "Level" }), "Honors")
  await snapshot(page, testInfo, "finalise-level")
  await dialog.getByRole("button", { name: "Finalise" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(/· Honors/)).toBeVisible()

  await page.goto("/reports")
  const card = page.getByRole("region", { name: "Transcript" })
  await card.getByRole("checkbox", { name: "Signature line" }).click()
  await card.getByRole("checkbox", { name: "Course descriptions" }).click()
  const url = await card.getByRole("link", { name: "Download PDF" }).getAttribute("href")
  expect(await download(page, testInfo, url!, "transcript.pdf")).toBe("%PDF")
  await card.getByRole("button", { name: "Archive PDF" }).click()
  await expect(
    page.getByRole("region", { name: "Archived reports" }).getByText("Transcript", { exact: true }),
  ).toBeVisible()
  await snapshot(page, testInfo, "reports-transcript")
})

test("a graduation plan fills from the official records", async ({ page }, testInfo) => {
  await page.goto("/")
  await openSection(page, "Records")
  await page.getByRole("link", { name: "Graduation plan" }).click()
  await page.getByRole("button", { name: "Add category" }).click()
  const dialog = page.getByRole("dialog", { name: "New category" })
  await dialog.getByLabel("Name").fill("Mathematics")
  await dialog.getByLabel("Credits required").fill("3")
  await dialog.getByRole("checkbox", { name: "Mathematics" }).click()
  await snapshot(page, testInfo, "category-dialog")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  const category = page.getByRole("region", { name: "Mathematics" })
  await expect(category.getByText("1 of 3 credits earned · 2 credits remaining")).toBeVisible()
  await expect(category.getByText(`${COURSE} · 1 credit · Freshman year`)).toBeVisible()
  await snapshot(page, testInfo, "graduation-plan")
})

test("recent work gives a pace, read against a target date", async ({ page }, testInfo) => {
  const [student] = await (await page.request.get("/api/students")).json()
  const subjects = await (await page.request.get("/api/subjects")).json()
  const math = subjects.find((s: { name: string }) => s.name === "Mathematics")
  const entry = await create(page, "/api/curricula", {
    family_id: student.family_id,
    subject_id: math.id,
    name: "Steady Practice",
    lesson_count: 40,
  })
  const enrollment = await create(page, "/api/enrollments", {
    student_id: student.id,
    curriculum_id: entry.id,
    started_date: daysFromToday(-40),
  })
  await page.goto(`/academics/${enrollment.id}`)
  await expect(page.getByText("0 of 40", { exact: true })).toBeVisible()
  await expect(page.getByText(/At this pace/)).toHaveCount(0)

  for (let lesson = 1; lesson <= 10; lesson++) {
    const done = await page.request.patch(
      `/api/enrollments/${enrollment.id}/lessons/${lesson}`,
      { data: { status: "completed", completed_date: daysFromToday(-28 + lesson * 2) } },
    )
    expect(done.status()).toBe(200)
  }
  await page.reload()
  await expect(page.getByText(/^At this pace, about \w+( \d{4})?$/)).toBeVisible()

  await rowAction(page, "Steady Practice", "Target date…")
  const dialog = page.getByRole("dialog", { name: "Target date: Steady Practice" })
  await dialog.getByLabel("Finish by").fill(daysFromToday(700))
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(/^Aim: finish by .* · about .* ahead$/)).toBeVisible()
  await snapshot(page, testInfo, "curriculum-pace")

  await page.goto("/settings/school-year")
  const shown = page.getByRole("checkbox", { name: "Show pace on curricula" })
  await expect(shown).toBeChecked()
  await snapshot(page, testInfo, "settings-pace")
  await shown.click()
  await page
    .getByRole("main")
    .locator("[data-slot=card]")
    .filter({ hasText: "Preferences" })
    .getByRole("button", { name: "Save" })
    .click()
  await page.goto(`/academics/${enrollment.id}`)
  await expect(page.getByText("10 of 40", { exact: true })).toBeVisible()
  await expect(page.getByText(/At this pace|^Aim:/)).toHaveCount(0)
})
