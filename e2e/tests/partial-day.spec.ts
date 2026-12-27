import { choose, expect, openSettings, test } from "./helpers"

test("the family chooses what a partial day counts as", async ({ page }) => {
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "School year and tracking" }).click()

  const setting = page.getByRole("combobox", { name: "A partial day counts as" })
  await expect(setting).toHaveText("A full day")
  await choose(page, setting, "Half a day")
  const card = page.locator('[data-slot="card"]').filter({ has: setting })
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/settings")),
    card.getByRole("button", { name: "Save" }).click(),
  ])

  await page.reload()
  await expect(setting).toHaveText("Half a day")
})
