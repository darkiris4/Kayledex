import { test as unwatched } from "@playwright/test"
import { expect, openSection, openSettings, rowAction, test } from "./helpers"

test.describe.configure({ mode: "serial" })

const SIBLING = "Robin"
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpKIQAAAABJRU5ErkJggg==",
  "base64",
)

test("more than one student is shown at a glance", async ({ page }) => {
  const [first] = await (await page.request.get("/api/students")).json()
  const added = await page.request.post("/api/students", {
    data: { family_id: first.family_id, name: SIBLING },
  })
  expect(added.status()).toBe(201)

  await page.goto("/")
  const everyone = page.getByRole("region", { name: "All students" })
  await expect(everyone.getByRole("button", { name: new RegExp(`^${SIBLING}`) })).toContainText(
    "No school year covers today",
  )
  await everyone.getByRole("button", { name: new RegExp(`^${SIBLING}`) }).click()
  await expect(page.getByText("No active school year")).toBeVisible()

  // Records says where a school year is added.
  await openSection(page, "Records")
  await expect(page.getByRole("link", { name: `Add one for ${SIBLING}` })).toBeVisible()

  const removed = await page.request.delete(`/api/students/${(await added.json()).id}`)
  expect(removed.status()).toBe(204)
})

// Reads are refused on purpose here, which the usual check on page errors would fail.
unwatched("a failed read is reported and can be tried again", async ({ page }) => {
  await page.route("**/api/students*", (route) => route.abort())
  await page.goto("/")
  await expect(page.getByRole("alert")).toContainText("Could not load from the server")
  // An installation that cannot be read is not taken for a new one.
  await expect(page.getByRole("button", { name: "Get Started" })).toHaveCount(0)

  await page.unroute("**/api/students*")
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible()

  await page.route("**/api/enrollments*", (route) => route.abort())
  await openSection(page, "Learning")
  await expect(page.getByRole("alert")).toContainText("Could not load from the server")
  await openSection(page, "Calendar")
  await expect(page.getByRole("alert")).toHaveCount(0)
})

test("the report year shows the dates it covers", async ({ page }) => {
  await page.goto("/reports")
  await expect(page.getByRole("combobox", { name: "School year" })).toContainText("(current)")
  await expect(page.getByText(/^Covers \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d\.$/)).toBeVisible()
})

test("a grade scale can start from letters and says what is missing", async ({ page }) => {
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "Grading" }).click()
  await page.getByRole("button", { name: "+ New Grade Scale" }).click()

  const dialog = page.getByRole("dialog", { name: "New Grade Scale" })
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled()
  await dialog.getByRole("button", { name: "Start from A–F" }).click()
  await expect(dialog.getByText("Give the scale a name.")).toBeVisible()
  await dialog.getByPlaceholder("e.g. Standard A-F").fill("Letters")
  await dialog.getByLabel("Cutoff for B").fill("")
  await expect(dialog.getByText(/^Give each letter its cutoff/)).toBeVisible()
  await dialog.getByRole("button", { name: "Remove B" }).click()
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("main").getByText(/A: 90% and up, C: 70% and up/)).toBeVisible()
})

test("a student photo is added and removed from the menu", async ({ page }) => {
  await page.goto("/settings/students")
  const [student] = await (await page.request.get("/api/students")).json()
  const chooser = page.waitForEvent("filechooser")
  await rowAction(page, student.name, "Add photo")
  await (await chooser).setFiles({ name: "face.png", mimeType: "image/png", buffer: PIXEL })
  await expect(page.getByRole("main").getByRole("img", { name: student.name })).toBeVisible()

  await rowAction(page, student.name, "Remove photo")
  await expect(page.getByRole("main").getByRole("img", { name: student.name })).toHaveCount(0)
})
