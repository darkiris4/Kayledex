import { expect, openSearch, openSection, test } from "./helpers"

test("records are found by their words and opened", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Calendar")
  await page.keyboard.press("/")
  const field = page.getByRole("searchbox", { name: "Search records" })
  await expect(field).toBeFocused()

  await field.fill("fraction")
  const activities = page.getByRole("region", { name: "Activities" })
  await expect(activities.getByRole("link", { name: /^Fractions practice/ })).toBeVisible()
  await expect(page.getByRole("region", { name: "Lessons" }).getByRole("link").first()).toBeVisible()

  // A lesson opens its curriculum on the lessons.
  await page.getByRole("region", { name: "Lessons" }).getByRole("link").first().click()
  await expect(page).toHaveURL(/\/academics\/[^/]+\?show=lessons$/)
  await expect(page.getByRole("button", { name: "Lessons", exact: true, pressed: true })).toBeVisible()
  await page.goBack()

  await activities.getByRole("link", { name: /^Fractions practice/ }).click()
  await expect(page).toHaveURL(/\/calendar\?date=\d{4}-\d\d-\d\d$/)
  await page.goBack()
  await expect(field).toHaveValue("fraction")

  await field.fill("nothing like this")
  await expect(page.getByRole("status")).toContainText("Nothing holds every word")

  // The way in from the sidebar or the avatar is there on every screen.
  await openSection(page, "Today")
  await openSearch(page)
  await expect(field).toBeVisible()
})
