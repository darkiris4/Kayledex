import { readFile } from "node:fs/promises"
import type { Locator, Page } from "@playwright/test"
import {
  choose,
  chooseField,
  dayDetail,
  daysFromToday,
  expect,
  input,
  openCurriculum,
  openSection,
  openSettings,
  pick,
  picked,
  rowAction,
  test,
} from "./helpers"

test.describe.configure({ mode: "serial" })

// Today as an assignment's row writes it.
const shortToday = () =>
  new Date(`${daysFromToday(0)}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  })

// The row of an assignment, by its name.
function assignment(page: Page, name: string) {
  return page.getByRole("main").getByRole("listitem").filter({ hasText: name })
}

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

  // Each step can be gone back over, and what was typed is still there.
  const back = page.getByRole("button", { name: "Back" })
  await back.click()
  await expect(page.getByPlaceholder("e.g. The Smith Family")).toHaveValue("The Test Family")
  await page.getByRole("button", { name: "Continue" }).click()

  await chooseField(page, page, "State", "Illinois Homeschool")
  await page.getByRole("button", { name: "Continue" }).click()

  await input(page, "Student Name").fill(STUDENT)
  await chooseField(page, page, "Grade Level", "4th")
  await page.getByRole("button", { name: "Continue" }).click()

  // The subjects the state requires are suggested and already checked.
  await expect(page.getByText(SUBJECT, { exact: true })).toBeVisible()
  await back.click()
  await expect(input(page, "Student Name")).toHaveValue(STUDENT)
  await page.getByRole("button", { name: "Continue" }).click()
  await page.getByRole("button", { name: "Continue" }).click()

  // Saving the steps again adds nothing twice.
  await back.click()
  await page.getByRole("button", { name: "Continue" }).click()
  for (const path of ["families", "students", "school-years"]) {
    expect(await (await page.request.get(`/api/${path}`)).json()).toHaveLength(1)
  }
  const names = (await (await page.request.get("/api/subjects")).json()).map(
    (subject: { name: string }) => subject.name,
  )
  expect(new Set(names).size).toBe(names.length)

  await page.getByRole("button", { name: "No, I'll start from today" }).click()
  await page.getByRole("button", { name: "Go to Today" }).click()

  await expect(page.getByRole("main").getByText(/school year$/)).toBeVisible()
  await expect(page.getByText("Nothing logged yet today.")).toBeVisible()
})

test("an activity logged for today shows on the Today page", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Log time" }).click()

  const dialog = page.getByRole("dialog")
  await pick(dialog, "Subject", SUBJECT)
  await dialog.getByLabel("Activity").fill(ACTIVITY)
  await dialog.getByLabel("Hours").fill("1")
  await dialog.getByLabel("Minutes").fill("30")
  await dialog.getByRole("button", { name: "Save" }).click()

  await expect(dialog).toBeHidden()
  const entry = page.getByRole("region", { name: "Logged today" }).getByRole("listitem")
  await expect(entry).toContainText(SUBJECT)
  await expect(entry).toContainText(ACTIVITY)
  await expect(page.getByText("1h 30m logged today")).toBeVisible()
})

test("a curriculum and a scored assignment can be added", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Learning")

  await page.getByRole("button", { name: "Curriculum", exact: true }).click()
  let dialog = page.getByRole("dialog")
  await pick(dialog, "Subject", SUBJECT)
  await input(dialog, "Name").fill(CURRICULUM)
  await dialog.getByRole("button", { name: "Lesson list" }).click()
  await dialog.getByLabel("Lesson list").fill(`number,name,assignments\n1,${LESSON},\n2,${SECOND_LESSON},Number line:quiz:5`)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  // Curricula are grouped by subject, with no grade before any work is scored.
  const group = page.getByRole("region", { name: SUBJECT })
  await expect(group.getByRole("link", { name: new RegExp(`^${CURRICULUM}`) })).toBeVisible()
  await expect(group.getByText(/\d%/)).toHaveCount(0)
  await openCurriculum(page, CURRICULUM)

  await expect(page.getByText("0 of 2", { exact: true })).toBeVisible()
  await pick(page, "Sections", "Lessons")
  await expect(page.getByText(`1. ${LESSON}`)).toBeVisible()
  await page.getByRole("checkbox", { name: "Lesson 1 completed" }).click()
  await expect(page.getByText("1 of 2", { exact: true })).toBeVisible()
  await expect(page.getByText("Next: lesson 2")).toBeVisible()

  await rowAction(page, SECOND_LESSON, "Add assignment: Number line")
  dialog = page.getByRole("dialog")
  await expect(input(dialog, "Name")).toHaveValue("Number line")
  await expect(input(dialog, "Points Possible")).toHaveValue("5")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()

  await pick(page, "Sections", "Assignments")
  await page.getByRole("button", { name: "Assignment", exact: true }).click()
  dialog = page.getByRole("dialog")
  await expect(picked(dialog, "Curriculum")).toHaveText(CURRICULUM)
  await input(dialog, "Name").fill(ASSESSMENT)
  await pick(dialog, "Type", "Assignment")
  await input(dialog, "Points Earned").fill("18")
  await input(dialog, "Points Possible").fill("20")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await expect(assignment(page, ASSESSMENT)).toContainText("18/20 points")
  await expect(assignment(page, ASSESSMENT)).toContainText("90% · A")
  await expect(page.getByText("A · 90%", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "Assignment", exact: true }).click()
  await input(dialog, "Name").fill("Times tables")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await expect(assignment(page, "Times tables")).toContainText("To do")
  await page.getByRole("checkbox", { name: "Times tables done" }).click()
  await expect(assignment(page, "Times tables")).not.toContainText("To do")
  await expect(assignment(page, "Times tables")).toContainText(shortToday())
})

test("several scores are entered in one sheet", async ({ page }) => {
  await page.goto("/")
  await openCurriculum(page, CURRICULUM)
  const dialog = page.getByRole("dialog")

  await page.getByRole("button", { name: "Assignment", exact: true }).click()
  await input(dialog, "Name").fill("Mental math")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: "Enter scores" }).click()
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled()
  await dialog.getByLabel("Points earned for Mental math").fill("9")
  await dialog.getByLabel("Points possible for Mental math").fill("10")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(assignment(page, "Mental math")).toContainText(`${shortToday()} · 9/10 points`)
  await expect(page.getByText("A · 90%", { exact: true })).toBeVisible()

  // Time logged from the page starts with its subject and curriculum.
  await pick(page, "Sections", "Time")
  await page.getByRole("button", { name: "Log time" }).click()
  await expect(picked(dialog, "Subject")).toHaveText(SUBJECT)
  await expect(picked(dialog, "Curriculum")).toHaveText(CURRICULUM)
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()

  await openSection(page, "Learning")
  await expect(page.getByRole("region", { name: SUBJECT }).getByText("A 90%")).toBeVisible()
})

test("notes are kept under a subject", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Learning")
  const group = page.getByRole("region", { name: SUBJECT })
  const dialog = page.getByRole("dialog")

  await expect(group.getByRole("button", { name: /^Show \d+ note/ })).toHaveCount(0)
  await group.getByRole("button", { name: "Add a note" }).click()
  await dialog.getByLabel("Note", { exact: true }).fill("Placement test: level 4")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await group.getByRole("button", { name: "Show 1 note" }).click()
  await group.getByRole("button", { name: /^Placement test/ }).click()
  await dialog.getByLabel("Note", { exact: true }).fill("Placement test: level 5")
  await pick(dialog, "Curriculum", CURRICULUM)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(group.getByRole("button", { name: /^Placement test: level 5/ })).toContainText(
    CURRICULUM,
  )
  await group.locator('input[type="file"]').setInputFiles({
    name: "result.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  })
  await expect(group.getByRole("button", { name: /result\.pdf$/ }).first()).toBeVisible()

  // A subject with no curriculum gets its notes under Records.
  await openSection(page, "Records")
  const notes = page.getByRole("region", { name: "Subject notes" })
  await expect(notes.getByText("Placement test: level 5")).toBeVisible()
  await notes.getByRole("button", { name: "Add a note" }).click()
  await pick(dialog, "Subject", SUBJECT)
  await dialog.getByLabel("Note", { exact: true }).fill("Counts money at the shop")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await notes
    .getByRole("listitem")
    .filter({ hasText: "Counts money" })
    .getByRole("button", { name: /^Actions for note/ })
    .click()
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await expect(notes.getByText("Counts money at the shop")).toBeHidden()
})

test("a counted curriculum is shared, edited in the library and applied", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Learning")

  await page.getByRole("button", { name: "Curriculum", exact: true }).click()
  let dialog = page.getByRole("dialog")
  await pick(dialog, "Subject", SUBJECT)
  await input(dialog, "Name").fill("Fact Drills")
  await dialog.getByLabel("Number of lessons").fill("30")
  await input(dialog, "Start at lesson (optional)").fill("11")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  const drills = page.getByRole("main").getByRole("link", { name: /^Fact Drills/ })
  await expect(drills).toContainText("Lesson 11 · 0 of 20 done")

  await page.goto("/settings/library")
  await rowAction(page, "library entry Fact Drills", "Edit")
  dialog = page.getByRole("dialog")
  await input(dialog, "Number of lessons").fill("40")
  page.once("dialog", (prompt) => prompt.accept())
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await openSection(page, "Learning")
  await expect(drills).toContainText("0 of 30 done")

  await openCurriculum(page, "Fact Drills")
  await pick(page, "Sections", "Lessons")
  await rowAction(page, "all lessons", "Complete through…")
  dialog = page.getByRole("dialog")
  await input(dialog, "Lesson number").fill("12")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText("2 of 30", { exact: true })).toBeVisible()
})

test("state requirements show what is documented", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Records")
  await expect(page.getByRole("heading", { name: "Illinois Homeschool" })).toBeVisible()

  const requirement = page
    .getByRole("list", { name: "Requirements" })
    .getByRole("listitem")
    .filter({ hasText: SUBJECT })
  await expect(requirement).toContainText("No subject mapped to this requirement yet.")
  await choose(page, requirement.getByRole("combobox"), SUBJECT)
  await requirement.getByRole("button", { name: "Map" }).click()
  await expect(requirement).toContainText("Documented")
})

async function download(page: Page, link: string, row?: string) {
  const scope = row
    ? page.getByRole("main").getByRole("listitem").filter({ hasText: row })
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

  const pdf = await download(page, "Download PDF", "Days and hours by status")
  expect(pdf.name).toBe("attendance-report.pdf")
  expect(pdf.content.subarray(0, 4).toString()).toBe("%PDF")

  const csv = await download(page, "Download CSV", "Every entry, day by day")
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

  await page.goto("/settings/library")
  await rowAction(page, `library entry ${CURRICULUM}`, "Edit")
  await expect(dialog.getByRole("heading", { name: "Edit curriculum" })).toBeVisible()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toBeHidden()

  await openSection(page, "Learning")
  await openCurriculum(page, CURRICULUM)
  await pick(page, "Sections", "Lessons")
  await page.getByRole("button", { name: `1. ${LESSON}` }).click()
  await input(dialog, "Name").fill(`${LESSON} again`)
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(`1. ${LESSON} again`)).toBeVisible()

  await rowAction(page, SECOND_LESSON, "Delete")
  await expect(page.getByText(`2. ${SECOND_LESSON}`)).toBeHidden()

  // Its one remaining lesson is done, so the completion review opens and marks nothing.
  await expect(
    dialog.getByRole("heading", { name: `Completion review: ${CURRICULUM}` }),
  ).toBeVisible()
  await dialog.getByRole("button", { name: "Not now" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("combobox", { name: `Status of ${CURRICULUM}` })).toHaveText("Active")

  await pick(page, "Sections", "Assignments")
  await rowAction(page, ASSESSMENT, "Remove")
  await expect(assignment(page, ASSESSMENT)).toBeHidden()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(assignment(page, ASSESSMENT)).toContainText("18/20 points")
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
    await expect(page.getByRole("heading", { name: screen, level: 1 })).toBeVisible()
    await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click()
  }

  await page.getByRole("main").getByRole("link", { name: "Grading" }).click()
  await rowAction(page, "Standard", "Edit")
  const dialog = page.getByRole("dialog")
  await dialog.getByLabel("Weight by assignment type").click()
  await dialog.getByLabel("Test %").fill("60")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog.getByText("Category weights must add up to 100")).toBeVisible()
  await dialog.getByLabel("Assignment %").fill("40")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("main").getByText(/weighted by type/)).toBeVisible()
  await page.getByRole("main").getByRole("link", { name: "Settings", exact: true }).click()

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

  // The screens of the main places offer the student switcher.
  await openSection(page, "Today")
  await page.getByRole("button", { name: `Account and student: ${STUDENT}` }).click()
  await page.getByRole("menuitemradio", { name: /^Robin/ }).click()
  await expect(page.getByRole("button", { name: "Account and student: Robin" })).toBeVisible()

  await page.getByRole("button", { name: /^Account and student/ }).click()
  await page.getByRole("menuitem", { name: "Dark mode" }).click()
  await expect(page.locator("html")).toHaveClass(/dark/)

  page.once("dialog", (confirm) => confirm.accept())
  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "Students and subjects" }).click()
  await rowAction(page, "Robin", "Delete")
  await openSection(page, "Today")
  await expect(page.getByRole("button", { name: `Account and student: ${STUDENT}` })).toBeVisible()
})

test("navigation and row menus are large enough to touch", async ({ page, isMobile }) => {
  test.skip(!isMobile, "touch targets apply to touch screens")
  async function expectTouchable(targets: Locator[]) {
    for (const target of targets) {
      const box = await target.boundingBox()
      expect(box!.width).toBeGreaterThanOrEqual(44)
      expect(box!.height).toBeGreaterThanOrEqual(44)
    }
  }
  await page.goto("/")
  await openSection(page, "Learning")
  await expectTouchable([
    ...(await page.getByRole("navigation", { name: "Main" }).getByRole("link").all()),
    page.getByRole("button", { name: /^Account and student/ }),
    page.getByRole("main").getByRole("link", { name: new RegExp(`^${CURRICULUM} `) }),
  ])

  await openCurriculum(page, CURRICULUM)
  await expectTouchable([page.getByRole("button", { name: `Actions for ${CURRICULUM}` })])
})

test("a day on the calendar opens its details", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Calendar")

  const today = Number(daysFromToday(0).slice(8))
  await page
    .getByRole("main")
    .getByRole("button", { name: new RegExp(`(^|\\D)${today}(\\D|$)`) })
    .click()
  const dialog = dayDetail(page, daysFromToday(0))
  await expect(dialog.getByText(ACTIVITY)).toBeVisible()

  await rowAction(page, ACTIVITY, "Remove")
  await expect(dialog.getByText(ACTIVITY)).toBeHidden()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(dialog.getByText(ACTIVITY)).toBeVisible()
})

test("an activity is logged against a curriculum and lesson", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Log time" }).click()
  const dialog = page.getByRole("dialog")
  await pick(dialog, "Subject", SUBJECT)

  // The curriculum used most recently is offered; another can be picked.
  await expect(picked(dialog, "Curriculum")).toHaveText(CURRICULUM)
  await pick(dialog, "Curriculum", "Fact Drills")

  const chip = dialog.getByRole("button", { name: "Log as Lesson 13" })
  await expect(chip).toHaveAttribute("aria-pressed", "false")
  await chip.click()
  await expect(dialog.getByLabel("Activity")).toHaveValue("Fact Drills Lesson 13")

  await pick(dialog, "Curriculum", CURRICULUM)
  await expect(dialog.getByLabel("Activity")).toHaveValue("")
  await pick(dialog, "Curriculum", "Fact Drills")
  await chip.click()
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()

  await openSection(page, "Learning")
  await expect(page.getByText(/3 of 30 done/)).toBeVisible()
})

test("an old activity is edited from the calendar and linked", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Calendar")
  const today = Number(daysFromToday(0).slice(8))
  await page
    .getByRole("main")
    .getByRole("button", { name: new RegExp(`(^|\\D)${today}(\\D|$)`) })
    .click()
  const dialog = dayDetail(page, daysFromToday(0))
  await expect(dialog.getByText("Fact Drills · Lesson 13")).toBeVisible()

  await rowAction(page, ACTIVITY, "Edit")
  const edit = page.getByRole("dialog", { name: /^Edit activity/ })
  await expect(edit.getByLabel("Activity")).toHaveValue(ACTIVITY)
  await pick(edit, "Curriculum", CURRICULUM)
  await edit.getByRole("button", { name: "Save" }).click()
  await expect(edit).toBeHidden()
  await expect(
    dialog.getByRole("listitem").filter({ hasText: ACTIVITY }).getByText(CURRICULUM, { exact: true }),
  ).toBeVisible()
})

test("past activities are previewed before they are linked", async ({ page }) => {
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "School year and tracking" }).click()
  await page.getByRole("button", { name: "Preview" }).click()
  // Two curricula are in use today, so nothing is linked on a guess.
  await expect(page.getByText("There is nothing to link.")).toBeVisible()
})

test("a curriculum finished early is reviewed and recorded as a course", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Learning")
  await openCurriculum(page, "Fact Drills")
  await page.getByRole("button", { name: "Finish…" }).click()
  const dialog = page.getByRole("dialog")

  await dialog.getByRole("button", { name: "Excuse the rest" }).click()
  await expect(dialog.getByRole("button", { name: "Excuse the rest" })).toBeHidden()
  await dialog.getByRole("button", { name: "Mark complete" }).click()
  await expect(dialog.getByText(`Completed ${daysFromToday(0)}`)).toBeVisible()

  await expect(dialog.getByLabel("Course name")).toHaveValue(SUBJECT)
  await dialog.getByLabel("Course name").fill("Arithmetic Facts")
  // Saving something else in the review leaves the typed name alone.
  await dialog.getByRole("textbox", { name: "Note" }).fill("Knows the tables")
  await dialog.getByRole("button", { name: "Save note" }).click()
  await expect(dialog.getByText(/Knows the tables/)).toBeVisible()
  await expect(dialog.getByLabel("Course name")).toHaveValue("Arithmetic Facts")
  await dialog.getByRole("button", { name: "Record course" }).click()
  await expect(dialog.getByText("Recorded as Arithmetic Facts")).toBeVisible()
  await dialog.getByRole("textbox", { name: "Note" }).fill("Recalls facts quickly")
  await dialog.getByRole("button", { name: "Save note" }).click()
  await expect(dialog.getByText(/Recalls facts quickly/)).toBeVisible()

  await dialog.getByRole("button", { name: "Create a new curriculum" }).click()
  const create = page.getByRole("dialog", { name: "Add curriculum" })
  await input(create, "Name").fill("Fact Drills Two")
  await create.getByLabel("Number of lessons").fill("1")
  await create.getByRole("button", { name: "Save" }).click()
  await expect(create).toBeHidden()
  await expect(dialog).toBeHidden()
  await openSection(page, "Learning")
  await expect(
    page.getByRole("main").getByRole("link", { name: /^Fact Drills Two/ }),
  ).toBeVisible()

  // Completing from the status control asks first; the record can be made afterwards.
  await openCurriculum(page, "Fact Drills Two")
  await choose(page, page.getByRole("combobox", { name: "Status of Fact Drills Two" }), "Completed")
  await dialog.getByRole("button", { name: "Mark complete" }).click()
  await expect(dialog.getByText(`Completed ${daysFromToday(0)}`)).toBeVisible()
  await dialog.getByRole("button", { name: "Done" }).click()

  await openSection(page, "Records")
  await expect(page.getByText("Arithmetic Facts", { exact: true })).toBeVisible()
  await expect(page.getByText("Recalls facts quickly")).toBeVisible()
  await page.getByRole("button", { name: "Create record for Fact Drills Two" }).click()
  await expect(
    page.getByRole("button", { name: "Create record for Fact Drills Two" }),
  ).toBeHidden()
  await expect(page.getByRole("button", { name: `Actions for ${SUBJECT}` })).toBeVisible()
})
