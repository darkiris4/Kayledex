import type { Page } from "@playwright/test"
import { keyboardCarry, mouseDrag, touchDragTo } from "./drag"
import { daysFromToday, expect, openCurriculum, openSection, pick, rowAction, test } from "./helpers"

test.describe.configure({ mode: "serial" })

const FIRST = "Reorder Primer"
const SECOND = "Second Shelf"
const ASSIGNMENT = "Shelf survey"
const NAMES = ["Alpha", "Bravo", "Charlie"]

async function create(page: Page, path: string, data: object) {
  const response = await page.request.post(path, { data })
  expect(response.status()).toBe(201)
  return response.json()
}

async function open(page: Page, name: string) {
  await page.goto("/")
  await openSection(page, "Learning")
  await openCurriculum(page, name)
}

const lessons = (page: Page) =>
  page.getByRole("region", { name: "Lessons" }).getByRole("listitem")

const assignments = (page: Page) => page.getByRole("region", { name: "Assignments" })

async function openLessons(page: Page, name: string) {
  await open(page, name)
  await pick(page, "Sections", "Lessons")
}

async function inOrder(page: Page, names: string[]) {
  await expect(lessons(page)).toHaveText(names.map((name, i) => new RegExp(`${i + 1}\\. ${name}`)))
}

test("two curricula are set up", async ({ page }) => {
  const students = await (await page.request.get("/api/students")).json()
  const student = students[0]
  const subjects = await (await page.request.get("/api/subjects")).json()
  let first = ""
  for (const name of [FIRST, SECOND]) {
    const curriculum = await create(page, "/api/curricula", {
      family_id: student.family_id,
      subject_id: subjects[0].id,
      name,
      tracking: "lessons",
      lessons: NAMES.map((lesson) => ({ name: lesson })),
    })
    const enrollment = await create(page, "/api/enrollments", {
      student_id: student.id,
      curriculum_id: curriculum.id,
    })
    first ||= enrollment.id
  }
  await create(page, "/api/assessments", {
    student_id: student.id,
    enrollment_id: first,
    name: ASSIGNMENT,
    type: "assignment",
  })
})

test("lessons are reordered by dragging and from the menu", async ({ page, isMobile }) => {
  await openLessons(page, FIRST)
  const drag = isMobile ? touchDragTo : mouseDrag
  const grip = (name: string) => page.getByRole("button", { name: `Drag ${name}` })
  await inOrder(page, NAMES)

  // The list ends the page; at its foot no lesson is under the tab bar of a phone.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await drag(page, grip("Charlie"), lessons(page).nth(0))
  await inOrder(page, ["Charlie", "Alpha", "Bravo"])

  await rowAction(page, "Charlie", "Move down")
  await inOrder(page, ["Alpha", "Charlie", "Bravo"])
  await rowAction(page, "Bravo", "Move up")
  await inOrder(page, NAMES)

  await page.reload()
  await pick(page, "Sections", "Lessons")
  await inOrder(page, NAMES)
})

test("a lesson is moved with the keyboard", async ({ page }) => {
  await openLessons(page, FIRST)

  await keyboardCarry(page, page.getByRole("button", { name: "Drag Alpha" }), ["ArrowDown"], "lesson 3")
  await page.keyboard.press("Space")
  await inOrder(page, ["Bravo", "Charlie", "Alpha"])

  await keyboardCarry(page, page.getByRole("button", { name: "Drag Alpha" }), ["ArrowUp"], "lesson 1")
  await page.keyboard.press("Space")
  await inOrder(page, NAMES)
})

test("an assignment is dragged to another curriculum", async ({ page, isMobile }) => {
  await open(page, FIRST)
  const drag = isMobile ? touchDragTo : mouseDrag
  const target = page.getByRole("list", { name: "Move to" }).getByRole("listitem").filter({ hasText: SECOND })

  await drag(page, page.getByRole("button", { name: `Drag ${ASSIGNMENT}` }), target)

  await expect(assignments(page).getByRole("status")).toContainText(`Moved ${ASSIGNMENT} to`)
  await expect(assignments(page).getByText("No assignments yet.")).toBeVisible()
  await open(page, SECOND)
  await expect(assignments(page).getByText(ASSIGNMENT)).toBeVisible()
})

test("an assignment is moved back from its menu", async ({ page }) => {
  await open(page, SECOND)
  await rowAction(page, ASSIGNMENT, "Move to curriculum…")
  const dialog = page.getByRole("dialog", { name: `Move ${ASSIGNMENT}` })
  await dialog.getByRole("combobox").click()
  await page.getByRole("option", { name: new RegExp(`: ${FIRST}$`) }).click()
  await dialog.getByRole("button", { name: "Move" }).click()

  await expect(dialog).toBeHidden()
  await expect(assignments(page).getByText("No assignments yet.")).toBeVisible()
  await open(page, FIRST)
  await expect(assignments(page).getByText(ASSIGNMENT)).toBeVisible()
})

test("the time logged on a curriculum is listed, the latest first", async ({ page }) => {
  await open(page, SECOND)
  await pick(page, "Sections", "Time")
  const time = page.getByRole("region", { name: "Time" })
  await expect(time.getByText("No time logged yet.")).toBeVisible()

  await time.getByRole("button", { name: "Log time" }).click()
  const dialog = page.getByRole("dialog", { name: "Log time" })
  await dialog.getByLabel("Activity").fill("Shelf reading")
  await dialog.getByLabel("Minutes").fill("45")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  const entries = time.getByRole("listitem")
  await expect(entries).toHaveText([/^Shelf reading.*45 min$/])

  const students = await (await page.request.get("/api/students")).json()
  const enrollments = await (
    await page.request.get(`/api/enrollments?student_id=${students[0].id}`)
  ).json()
  const enrollment = enrollments.find((e: { name: string }) => e.name === SECOND)
  await create(page, "/api/quick-log", {
    student_id: students[0].id,
    enrollment_id: enrollment.id,
    date: daysFromToday(-1),
    activity_description: "Shelf sorting",
    duration_minutes: 90,
  })

  await page.reload()
  await pick(page, "Sections", "Time")
  await expect(entries).toHaveText([/^Shelf reading.*45 min$/, /^Shelf sorting.*90 min$/])

  // Later files count what has been logged today and yesterday, so these are removed.
  const logged = await page.request.get(`/api/enrollments/${enrollment.id}/activities`)
  for (const { id } of await logged.json()) {
    expect((await page.request.delete(`/api/instruction-records/${id}`)).status()).toBe(204)
  }
})
