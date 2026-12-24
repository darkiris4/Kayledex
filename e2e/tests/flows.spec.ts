import { readFile } from "node:fs/promises"
import type { Page } from "@playwright/test"
import {
  choose,
  chooseField,
  daysFromToday,
  expect,
  input,
  openSection,
  openSettings,
  rowAction,
  test,
} from "./helpers"

test.describe.configure({ mode: "serial" })

const STUDENT = "Kaylee"
const SUBJECT = "Mathematics"
const ACTIVITY = "Fractions practice"
const COURSE = "4th Grade Mathematics"
const CURRICULUM = "Saxon Math 4"
const LESSON = "Adding fractions"
const ASSESSMENT = "Chapter 3 worksheet"

test("first run sets up a household, a student and subjects", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Get Started" }).click()

  await page.getByPlaceholder("e.g. The Smith Family").fill("The Test Family")
  await input(page, "School Year Starts").fill(daysFromToday(-120))
  await input(page, "School Year Ends").fill(daysFromToday(200))
  await page.getByRole("button", { name: "Continue" }).click()

  await chooseField(page, page, "State", "Illinois Homeschool")
  await page.getByRole("button", { name: "Continue" }).click()

  await input(page, "Student Name").fill(STUDENT)
  await chooseField(page, page, "Grade Level", "4th")
  await page.getByRole("button", { name: "Continue" }).click()

  // The subjects the state requires are suggested and already checked.
  await expect(page.getByText(SUBJECT, { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()

  await page.getByRole("button", { name: "No, I'll start from today" }).click()
  await page.getByRole("button", { name: "Go to Today" }).click()

  await expect(page.getByRole("heading", { name: /School Year$/ })).toBeVisible()
  await expect(page.getByText("Nothing logged yet today.")).toBeVisible()
})

test("an activity logged for today shows on the Today page", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "+ Add Subject" }).click()

  const dialog = page.getByRole("dialog")
  await choose(page, dialog.getByRole("combobox", { name: "Subject" }), SUBJECT)
  await dialog.getByLabel("Activity").fill(ACTIVITY)
  await dialog.getByLabel("Hours").fill("1")
  await dialog.getByLabel("Minutes").fill("30")
  await dialog.getByRole("button", { name: "Save" }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByText(`✓ ${SUBJECT} — ${ACTIVITY}`)).toBeVisible()
  await expect(page.getByText("1h 30m logged today")).toBeVisible()
})

test("a curriculum and a scored assignment can be added to a course", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Learning")

  await page.getByRole("button", { name: "+ Add Course" }).click()
  let dialog = page.getByRole("dialog")
  await chooseField(page, dialog, "Subject", SUBJECT)
  await input(dialog, "Course Name").fill(COURSE)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: "+ Add Curriculum" }).click()
  dialog = page.getByRole("dialog")
  await input(dialog, "Name").fill(CURRICULUM)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: "+ Add Lesson" }).click()
  dialog = page.getByRole("dialog")
  await input(dialog, "Name").fill(LESSON)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(`1. ${LESSON}`)).toBeVisible()
  await expect(page.getByText("0/1 · 0%")).toBeVisible()

  await page.getByRole("button", { name: "+ Add Assessment" }).click()
  dialog = page.getByRole("dialog")
  await chooseField(page, dialog, "Subject", SUBJECT)
  await chooseField(page, dialog, "Course", COURSE)
  await input(dialog, "Name").fill(ASSESSMENT)
  await chooseField(page, dialog, "Type", "Assignment")
  await input(dialog, "Points Earned").fill("18")
  await input(dialog, "Points Possible").fill("20")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByText(`${SUBJECT}: ${ASSESSMENT} (18/20)`)).toBeVisible()
  await expect(page.getByText(/^90% .*A/)).toBeVisible()
})

test("state requirements show what is documented", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Records")
  await expect(page.getByRole("heading", { name: "Illinois Homeschool" })).toBeVisible()

  const requirement = page.getByRole("listitem").filter({ hasText: SUBJECT })
  await expect(requirement).toContainText("No subject mapped to this requirement yet.")
  await choose(page, requirement.getByRole("combobox"), SUBJECT)
  await requirement.getByRole("button", { name: "Map" }).click()
  await expect(requirement).toContainText("Documented")
})

async function download(page: Page, link: string, row?: string) {
  const scope = row
    ? page.locator('[data-slot="card"]').filter({ hasText: row })
    : page.getByRole("main")
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    scope.getByRole("link", { name: link }).click(),
  ])
  return { name: file.suggestedFilename(), content: await readFile(await file.path()) }
}

test("reports download as PDF, CSV and a bundle", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Records")
  await page.getByRole("link", { name: "Reports", exact: true }).click()

  const pdf = await download(page, "Download PDF", "Attendance Report")
  expect(pdf.name).toBe("attendance-report.pdf")
  expect(pdf.content.subarray(0, 4).toString()).toBe("%PDF")

  const csv = await download(page, "Download CSV", "Daily Activity Log")
  expect(csv.name).toBe("daily-activity-log.csv")
  expect(csv.content.toString()).toContain(ACTIVITY)
  expect(csv.content.toString()).toContain(ASSESSMENT)

  const bundle = await download(page, "Download All (PDF)")
  expect(bundle.name).toMatch(/-reports-pdf\.zip$/)
  expect(bundle.content.subarray(0, 2).toString()).toBe("PK")
})

test("a row opens its details, with further actions in its menu", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Learning")
  const dialog = page.getByRole("dialog")

  await page.getByRole("button", { name: `1. ${LESSON}` }).click()
  await input(dialog, "Name").fill(`${LESSON} again`)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(`1. ${LESSON} again`)).toBeVisible()

  await rowAction(page, COURSE, "Edit")
  await expect(dialog.getByRole("heading", { name: "Edit Course" })).toBeVisible()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()

  page.once("dialog", (confirm) => confirm.accept())
  await rowAction(page, `${LESSON} again`, "Delete")
  await expect(page.getByText(`1. ${LESSON} again`)).toBeHidden()

  page.once("dialog", (confirm) => confirm.dismiss())
  await rowAction(page, ASSESSMENT, "Remove")
  await expect(page.getByText(`${SUBJECT}: ${ASSESSMENT} (18/20)`)).toBeVisible()
})

test("every settings screen opens from the grouped list", async ({ page }) => {
  await page.goto("/")
  await openSettings(page)

  for (const screen of [
    "Family details",
    "School year and tracking",
    "Grading",
    "Report branding",
    "Appearance",
    "Calendar colors",
    "Backup and export",
    "Delete everything",
  ]) {
    await page.getByRole("main").getByRole("link", { name: screen }).click()
    await expect(page.getByRole("heading", { name: screen, level: 2 })).toBeVisible()
    await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click()
  }

  await page.getByRole("main").getByRole("link", { name: "Backup and export" }).click()
  const backup = await download(page, "Download Backup")
  expect(backup.content.subarray(0, 2).toString()).toBe("PK")
})

test("students are managed from settings and switched from the avatar", async ({ page }) => {
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "Students and subjects" }).click()
  const dialog = page.getByRole("dialog")

  await page.getByRole("button", { name: "+ Add Student" }).click()
  await input(dialog, "Name").fill("Robin")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await rowAction(page, "Robin", "Edit")
  await expect(input(dialog, "Name")).toHaveValue("Robin")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: `Account and student: ${STUDENT}` }).click()
  await page.getByRole("menuitemradio", { name: /^Robin/ }).click()
  await expect(page.getByRole("button", { name: "Account and student: Robin" })).toBeVisible()

  await page.getByRole("button", { name: /^Account and student/ }).click()
  await page.getByRole("menuitem", { name: "Dark mode" }).click()
  await expect(page.locator("html")).toHaveClass(/dark/)

  page.once("dialog", (confirm) => confirm.accept())
  await rowAction(page, "Robin", "Delete")
  await expect(page.getByRole("button", { name: `Account and student: ${STUDENT}` })).toBeVisible()
})

test("navigation and row menus are large enough to touch", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch targets apply to touch screens")
  await page.goto("/")
  await openSection(page, "Learning")

  const targets = [
    ...(await page.getByRole("navigation", { name: "Main" }).getByRole("link").all()),
    page.getByRole("button", { name: /^Account and student/ }),
    page.getByRole("button", { name: `Actions for ${COURSE}` }),
  ]
  for (const target of targets) {
    const box = await target.boundingBox()
    expect(box!.width).toBeGreaterThanOrEqual(44)
    expect(box!.height).toBeGreaterThanOrEqual(44)
  }
})

test("a day on the calendar opens its details", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Calendar")

  const today = Number(daysFromToday(0).slice(8))
  await page
    .getByRole("main")
    .getByRole("button", { name: new RegExp(`(^|\\D)${today}(\\D|$)`) })
    .click()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText(ACTIVITY)).toBeVisible()

  page.once("dialog", (confirm) => confirm.dismiss())
  await rowAction(page, ACTIVITY, "Remove")
  await expect(dialog.getByText(ACTIVITY)).toBeVisible()

  await dialog.getByRole("button", { name: "Close" }).click()
  await expect(dialog).toBeHidden()
})
