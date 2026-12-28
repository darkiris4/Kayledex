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

// Opens one of the places from the bottom tabs or the sidebar, whichever is showing.
export async function openSection(page: Page, name: string) {
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true }).click()
}

// Opens a curriculum's page from its row in Learning.
export async function openCurriculum(page: Page, name: string) {
  await openSection(page, "Learning")
  await page
    .getByRole("main")
    .getByRole("link", { name: new RegExp(`^${name} (?!Two)`) })
    .click()
  await expect(page.getByRole("heading", { name, exact: true, level: 1 })).toBeVisible()
}

// Search and Settings are at the foot of the sidebar, and behind the avatar on narrow
// screens.
async function openFromMenu(page: Page, name: string) {
  const account = page.getByRole("button", { name: /^Account and student/ })
  await expect(account).toBeVisible()
  const link = page
    .getByRole("complementary")
    .getByRole("link", { name: new RegExp(`^${name}`) })
  if (await link.isVisible()) {
    await link.click()
  } else {
    await account.click()
    await page.getByRole("menuitem", { name }).click()
  }
}

export async function openSettings(page: Page) {
  await openFromMenu(page, "Settings")
}

export async function openSearch(page: Page) {
  await openFromMenu(page, "Search")
}

// Picks an entry from the overflow menu of a row.
export async function rowAction(page: Page, row: string, action: string) {
  await page.getByRole("button", { name: `Actions for ${row}` }).click()
  await page.getByRole("menuitem", { name: action, exact: true }).click()
}

// A set of choices in a dialog, each a button that is pressed once chosen.
export function chips(scope: Page | Locator, label: string): Locator {
  return scope.getByRole("group", { name: label, exact: true })
}

export async function pick(scope: Page | Locator, label: string, option: string) {
  await chips(scope, label).getByRole("button", { name: option, exact: true }).click()
}

export function picked(scope: Page | Locator, label: string): Locator {
  return chips(scope, label).getByRole("button", { pressed: true })
}

// The details of the chosen day, under the calendar.
export function dayDetail(page: Page, date: string): Locator {
  return page.getByRole("region", { name: date, exact: true })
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
