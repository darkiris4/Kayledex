import { readFile, writeFile } from "node:fs/promises"
import type { Page, TestInfo } from "@playwright/test"
import { daysFromToday, expect, openSection, rowAction, test } from "./helpers"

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
  await page.getByRole("link", { name: "Reports" }).click()
  await page.getByRole("button", { name: "Archive PDF" }).click()

  const archived = page.getByRole("region", { name: "Archived reports" })
  await expect(archived.getByText(/^SHA-256 [0-9a-f]{64}$/)).toBeVisible()
  await snapshot(page, testInfo, "reports-archived")
  const url = await archived.getByRole("link", { name: "Download" }).getAttribute("href")
  expect(await download(page, testInfo, url!, "archived-report-card.pdf")).toBe("%PDF")
})
