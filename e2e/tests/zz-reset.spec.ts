import { expect, openSettings, test } from "./helpers"

// Runs after every other file, since it erases the installation they build up.
test("everything is erased only after the word is typed, with a backup first", async ({ page }) => {
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "Delete everything" }).click()
  await page.getByRole("main").getByRole("button", { name: "Delete Everything" }).click()

  const dialog = page.getByRole("dialog")
  const confirm = dialog.getByRole("button", { name: "Delete Everything" })
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel("Type RESET to confirm").fill("reset")
  await expect(confirm).toBeDisabled()
  await dialog.getByLabel("Type RESET to confirm").fill("RESET")
  await confirm.click()

  await expect(dialog.getByRole("heading", { name: "Everything was deleted" })).toBeVisible()
  await expect(dialog.getByText(/^kayledex-before-reset-.*\.tar\.gz$/)).toBeVisible()
  await dialog.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("button", { name: "Get Started" })).toBeVisible()
})
