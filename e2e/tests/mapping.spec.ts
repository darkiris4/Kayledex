import type { Page } from "@playwright/test"
import { keyboardCarry, mouseDrag, touchDrag, touchDragTo } from "./drag"
import { expect, openSection, test } from "./helpers"

test.describe.configure({ mode: "serial" })

const SOCIAL = "Social Sciences"
const ARTS = "Fine Arts"
const HEALTH = "Physical Development and Health"
// The list of subjects is beside the requirements on a wide screen and above them on a
// narrow one.
const KEYS = ["ArrowLeft", "ArrowDown", "ArrowUp"]

const row = (page: Page, label: string) =>
  page
    .getByRole("list", { name: "Requirements" })
    .getByRole("listitem")
    .filter({ hasText: new RegExp(`^\\W*${label}`) })

const listed = (page: Page, subject: string) =>
  page.getByRole("group", { name: "Subjects to map" }).getByRole("button", { name: subject })

const mapped = (page: Page, label: string, subject: string) =>
  row(page, label).getByRole("button", { name: subject, exact: true })

// The subjects of a requirement are out of sight until its row is opened.
async function expand(page: Page, label: string) {
  const toggle = row(page, label).getByRole("button", { name: `Subjects for ${label}` })
  await expect(toggle).toBeVisible()
  if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click()
}

async function open(page: Page) {
  await page.goto("/")
  await openSection(page, "Records")
  await expect(listed(page, ARTS)).toBeVisible()
  // The profile's notes arrive last and move the list down.
  await expect(page.getByText(/^Sourced from/)).toBeVisible()
}

test("a subject is mapped and unmapped by dragging", async ({ page, isMobile }) => {
  await open(page)
  const drag = isMobile ? touchDragTo : mouseDrag

  await drag(page, listed(page, ARTS), row(page, ARTS))
  await expand(page, ARTS)
  await expect(mapped(page, ARTS, ARTS)).toBeVisible()
  await expect(row(page, ARTS)).toContainText("Mapped, but not yet documented")

  // A second subject, then one moved from a requirement to another.
  await drag(page, listed(page, HEALTH), row(page, ARTS))
  await expect(mapped(page, ARTS, HEALTH)).toBeVisible()
  await drag(page, mapped(page, ARTS, HEALTH), row(page, HEALTH))
  await expand(page, HEALTH)
  await expect(mapped(page, HEALTH, HEALTH)).toBeVisible()
  await expect(mapped(page, ARTS, HEALTH)).toHaveCount(0)

  // Dragged out of the requirements.
  const outside = page.getByText(/^Drag a subject onto a requirement/)
  await drag(page, mapped(page, HEALTH, HEALTH), outside)
  await expect(mapped(page, HEALTH, HEALTH)).toHaveCount(0)
  await drag(page, mapped(page, ARTS, ARTS), outside)
  await expect(row(page, ARTS)).toContainText("No subject mapped")
})

test("a subject is mapped with the keyboard, with announcements", async ({ page }) => {
  await open(page)

  await keyboardCarry(page, listed(page, SOCIAL), KEYS, SOCIAL)
  await page.keyboard.press("Escape")
  await expect(page.getByText(`Cancelled. ${SOCIAL} stays where it was.`)).toBeAttached()
  await expect(row(page, SOCIAL)).toContainText("No subject mapped")

  await keyboardCarry(page, listed(page, SOCIAL), KEYS, SOCIAL)
  await page.keyboard.press("Space")
  await expect(page.getByText(`Dropped ${SOCIAL} on ${SOCIAL}.`)).toBeAttached()
  await expand(page, SOCIAL)
  await expect(mapped(page, SOCIAL, SOCIAL)).toBeVisible()
})

test("a mapping is removed and made again without dragging", async ({ page }) => {
  await open(page)

  await expand(page, SOCIAL)
  await page.getByRole("button", { name: `Unmap ${SOCIAL} from ${SOCIAL}` }).click()
  await expect(row(page, SOCIAL)).toContainText("No subject mapped")

  await row(page, SOCIAL).getByRole("combobox").click()
  await page.getByRole("option", { name: SOCIAL, exact: true }).click()
  await row(page, SOCIAL).getByRole("button", { name: "Map", exact: true }).click()
  await expand(page, SOCIAL)
  await expect(mapped(page, SOCIAL, SOCIAL)).toBeVisible()
})

test("a swipe over a subject scrolls the page instead of lifting it", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "touch screens only")
  await page.setViewportSize({ width: 390, height: 500 })
  await open(page)

  const chip = listed(page, SOCIAL)
  const box = (await chip.boundingBox())!
  await touchDrag(page, chip, { x: box.x + box.width / 2, y: box.y - 200 }, 0)

  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50)
  await expect(page.getByText(`Picked up ${SOCIAL}.`)).toHaveCount(0)
})
