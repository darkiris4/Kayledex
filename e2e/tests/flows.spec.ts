import { readFile } from "node:fs/promises"
import type { Page } from "@playwright/test"
import {
  choose,
  chooseField,
  daysFromToday,
  expect,
  input,
  openSection,
  test,
} from "./helpers"

test.describe.configure({ mode: "serial" })

const STUDENT = "Kaylee"
const SUBJECT = "Mathematics"
const ACTIVITY = "Fractions practice"
const CURRICULUM = "Saxon Math 4"
const LESSON = "Adding fractions"
const SECOND_LESSON = "Comparing fractions"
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
  await page.getByRole("button", { name: "Go to Dashboard" }).click()

  await expect(page.getByRole("heading", { name: /School Year$/ })).toBeVisible()
  await expect(page.getByText("Nothing logged yet today.")).toBeVisible()
})

test("an activity logged for today shows on the dashboard", async ({ page }) => {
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

test("a curriculum and a scored assignment can be added", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Academics")

  await page.getByRole("button", { name: "+ Add Curriculum" }).click()
  let dialog = page.getByRole("dialog")
  await chooseField(page, dialog, "Subject", SUBJECT)
  await input(dialog, "Name").fill(CURRICULUM)
  await dialog.getByRole("button", { name: "Lesson list" }).click()
  await dialog.getByLabel("Lesson list").fill(`${LESSON}\n${SECOND_LESSON}`)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByText(`1. ${LESSON}`)).toBeVisible()
  await expect(page.getByText("0/2 · 0%")).toBeVisible()
  await page.getByRole("checkbox", { name: "Lesson 1 completed" }).click()
  await expect(page.getByText("1/2 · 50%")).toBeVisible()
  await expect(page.getByText("Next: lesson 2")).toBeVisible()

  await page.getByRole("button", { name: "+ Add Assessment" }).click()
  dialog = page.getByRole("dialog")
  await chooseField(page, dialog, "Subject", SUBJECT)
  await chooseField(page, dialog, "Curriculum", CURRICULUM)
  await input(dialog, "Name").fill(ASSESSMENT)
  await chooseField(page, dialog, "Type", "Assignment")
  await input(dialog, "Points Earned").fill("18")
  await input(dialog, "Points Possible").fill("20")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByText(`${SUBJECT}: ${ASSESSMENT} (18/20)`)).toBeVisible()
  await expect(page.getByText(/^90% .*A/)).toBeVisible()
})

test("a counted curriculum is shared, edited in the library and applied", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Academics")

  await page.getByRole("button", { name: "+ Add Curriculum" }).click()
  let dialog = page.getByRole("dialog")
  await chooseField(page, dialog, "Subject", SUBJECT)
  await input(dialog, "Name").fill("Fact Drills")
  await dialog.getByLabel("Number of lessons").fill("30")
  await input(dialog, "Start at lesson (optional)").fill("11")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText("0/20 · 0%")).toBeVisible()
  await expect(page.getByText("Next: lesson 11")).toBeVisible()

  await page
    .getByRole("listitem")
    .filter({ hasText: "Fact Drills" })
    .getByRole("button", { name: "Edit" })
    .click()
  dialog = page.getByRole("dialog")
  await input(dialog, "Number of lessons").fill("40")
  page.once("dialog", (prompt) => prompt.accept())
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText("0/30 · 0%")).toBeVisible()
})

test("state requirements show what is documented", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "State Requirements")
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
  await openSection(page, "Reports")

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
