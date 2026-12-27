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
  await expect(page.getByRole("heading", { name, exact: true, level: 2 })).toBeVisible()
}

// Settings is at the foot of the sidebar, and behind the avatar on narrow screens.
export async function openSettings(page: Page) {
  const account = page.getByRole("button", { name: /^Account and student/ })
  await expect(account).toBeVisible()
  const link = page.getByRole("link", { name: "Settings", exact: true })
  if (await link.isVisible()) {
    await link.click()
  } else {
    await account.click()
    await page.getByRole("menuitem", { name: "Settings" }).click()
  }
}

// Picks an entry from the overflow menu of a row.
export async function rowAction(page: Page, row: string, action: string) {
  await page.getByRole("button", { name: `Actions for ${row}` }).click()
  await page.getByRole("menuitem", { name: action, exact: true }).click()
}

// A day of the calendar is shown in a panel beside the month on wide screens, and in a
// dialog on narrow ones.
export function dayDetail(page: Page, date: string): Locator {
  return page
    .getByRole("dialog", { name: date, exact: true })
    .or(page.getByRole("region", { name: date, exact: true }))
}

export async function closeDay(page: Page, date: string) {
  const dialog = page.getByRole("dialog", { name: date, exact: true })
  if (!(await dialog.count())) return
  await dialog.getByRole("button", { name: "Close" }).click()
  await expect(dialog).toBeHidden()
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
