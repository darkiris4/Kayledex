import { expect, test as base, type Locator, type Page } from "@playwright/test"

// Every test also fails on an uncaught error in the page or a server error from the API.
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const problems: string[] = []
    page.on("pageerror", (error) => problems.push(`page error: ${error.message}`))
    page.on("response", (response) => {
      if (response.status() >= 500) problems.push(`${response.status()} from ${response.url()}`)
    })
    await use(page)
    expect(problems).toEqual([])
  },
})

export { expect }

// Dates are local to the browser; the runner and the app both use UTC.
export function daysFromToday(days: number): string {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

// Opens a page from the header, through the menu on narrow screens.
export async function openSection(page: Page, name: string) {
  const menu = page.getByRole("button", { name: "Open menu" })
  await expect(menu.or(page.getByRole("link", { name, exact: true })).first()).toBeVisible()
  if (await menu.isVisible()) await menu.click()
  await page.getByRole("link", { name, exact: true }).click()
}

// The wrapper holding a field's label and its control. Many labels are not tied to
// their control, so the control is found next to the label text.
function field(scope: Page | Locator, label: string): Locator {
  return scope.getByText(label, { exact: true }).locator("..")
}

export function input(scope: Page | Locator, label: string): Locator {
  return field(scope, label).locator("input")
}

export async function choose(page: Page, trigger: Locator, option: string) {
  await trigger.click()
  await page.getByRole("option", { name: option, exact: true }).click()
}

export async function chooseField(
  page: Page,
  scope: Page | Locator,
  label: string,
  option: string,
) {
  await choose(page, field(scope, label).getByRole("combobox"), option)
}
