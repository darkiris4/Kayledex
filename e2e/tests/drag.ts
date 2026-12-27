import type { Locator, Page } from "@playwright/test"

async function centerOf(target: Locator) {
  const box = await target.boundingBox()
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
}

type Point = { x: number; y: number }

// The page may scroll by itself while something is dragged near an edge, so the pointer
// follows the target for a moment before letting go, as a person would.
async function follow(page: Page, target: Locator, move: (to: Point) => Promise<unknown>) {
  let last = ""
  let still = 0
  for (let attempt = 0; attempt < 50 && still < 4; attempt++) {
    await page.waitForTimeout(100)
    const at = await centerOf(target)
    await move(at)
    const key = `${at.x},${at.y}`
    still = key === last ? still + 1 : 0
    last = key
  }
}

export async function mouseDrag(page: Page, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded()
  const from = await centerOf(source)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(from.x + 10, from.y + 10, { steps: 3 })
  const to = await centerOf(target)
  await page.mouse.move(to.x, to.y, { steps: 15 })
  await follow(page, target, (at) => page.mouse.move(at.x, at.y))
  await page.mouse.up()
}

// Playwright has no touch drag, so the touch events are sent to Chromium directly. A
// finger that stays still for `holdMs` before moving picks the item up.
export async function touchDrag(
  page: Page,
  source: Locator,
  target: Locator | Point,
  holdMs: number,
) {
  await source.scrollIntoViewIfNeeded()
  const from = await centerOf(source)
  const session = await page.context().newCDPSession(page)
  const touch = (type: string, x?: number, y?: number) =>
    session.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: x === undefined ? [] : [{ x, y: y! }],
    })
  await touch("touchStart", from.x, from.y)
  await page.waitForTimeout(holdMs)
  // Read after the hold, as some targets only show once something is picked up.
  const to = "boundingBox" in target ? await centerOf(target) : target
  const steps = 12
  for (let step = 1; step <= steps; step++) {
    await touch(
      "touchMove",
      from.x + ((to.x - from.x) * step) / steps,
      from.y + ((to.y - from.y) * step) / steps,
    )
    await page.waitForTimeout(16)
  }
  if ("boundingBox" in target) await follow(page, target, (at) => touch("touchMove", at.x, at.y))
  await touch("touchEnd")
  await session.detach()
}

export async function touchDragTo(page: Page, source: Locator, target: Locator) {
  await touchDrag(page, source, target, 450)
}

// Picks up with the keyboard and steps through the places with the arrow keys until the
// announcement names the wanted one, leaving the item held. The keys are tried in turn,
// each for as long as it leads somewhere new.
export async function keyboardCarry(page: Page, source: Locator, keys: string[], place: string) {
  await source.focus()
  await page.keyboard.press("Space")
  const arrived = page.getByText(`is over ${place}.`)
  const announced = page.getByText(/ is (over|not over) /)
  for (const key of keys) {
    let last = ""
    for (let step = 0; step < 15; step++) {
      await page.keyboard.press(key)
      // Announcements of movement are held back briefly.
      await page.waitForTimeout(700)
      if (await arrived.count()) return
      const now = (await announced.allTextContents()).join()
      if (now === last) break
      last = now
    }
  }
  throw new Error(`the keyboard did not reach ${place}`)
}
