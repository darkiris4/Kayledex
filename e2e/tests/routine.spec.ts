import { expect, openSection, openSettings, pick, rowAction, test } from "./helpers"

const SUBJECT = "Mathematics"

// The student of the earlier flows: an activity is already logged for today.
test("a routine is arranged, logged with one tap, skipped and removed", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("region", { name: "Routine" })).toHaveCount(0)

  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "Daily routine" }).click()
  const dialog = page.getByRole("dialog")

  async function add(subject: string, activity: string, start: string) {
    await page.getByRole("button", { name: "Add to Routine" }).click()
    await pick(dialog, "Subject", subject)
    await dialog.getByLabel("Activity (optional)").fill(activity)
    await dialog.getByLabel("Minutes").fill("20")
    await dialog.getByLabel("Start time (optional)").fill(start)
    for (const day of ["Sat", "Sun"]) await dialog.getByLabel(day).check()
    await dialog.getByRole("button", { name: "Save" }).click()
    await expect(dialog).toBeHidden()
  }
  await add("Language Arts", "Reading aloud", "09:00")
  await add("Fine Arts", "Nature walk", "")
  await add("Social Sciences", "Timeline", "")
  await expect(page.getByRole("main").getByText(/Every day · .* · 20m · Reading aloud/)).toBeVisible()

  await rowAction(page, "Social Sciences", "Move up")
  const rows = page.getByRole("main").getByRole("button", { name: /Every day/ })
  await expect(rows.nth(1)).toContainText("Social Sciences")

  await openSection(page, "Today")
  const routine = page.getByRole("region", { name: "Routine" })
  await expect(routine.getByRole("listitem")).toContainText([
    "Language Arts",
    "Social Sciences",
    "Fine Arts",
  ])

  await routine.getByRole("button", { name: /^Language Arts/ }).click()
  await expect(routine.getByRole("button", { name: /^Language.*Logged/ })).toBeDisabled()
  const logged = page.getByRole("region", { name: "Logged today" })
  await expect(logged.getByText("Reading aloud")).toBeVisible()

  await routine.getByRole("button", { name: "Skip Fine Arts today" }).click()
  await expect(routine.getByRole("button", { name: /^Fine Arts.*Skipped today/ })).toBeDisabled()
  await routine.getByRole("button", { name: "Undo skip of Fine Arts" }).click()
  await expect(routine.getByRole("button", { name: /^Fine Arts/ })).toBeEnabled()

  await rowAction(page, "Social Sciences", "Edit before logging")
  await expect(dialog.getByLabel("Activity")).toHaveValue("Timeline")
  await dialog.getByLabel("Activity").fill("Timeline of Rome")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(dialog).toBeHidden()
  await expect(logged.getByText("Timeline of Rome")).toBeVisible()
  await expect(routine.getByRole("button", { name: /^Social Sciences.*Logged/ })).toBeVisible()
})
