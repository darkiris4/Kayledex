import { expect, test } from "@playwright/test"

// Service workers are only offered to secure pages, so the test's plain HTTP address is
// declared one. It is a file of its own because it needs a browser started for it, which
// also puts it after the other files, so it does not count on their records.
test.use({
  channel: "chromium",
  launchOptions: {
    args: [`--unsafely-treat-insecure-origin-as-secure=${process.env.BASE_URL ?? "http://localhost:8080"}`],
  },
})

test("the app shell is kept and no records are", async ({ page, context }) => {
  await page.goto("/")
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect(
    page.getByRole("button", { name: "Get Started" }).or(page.getByRole("navigation", { name: "Main" })),
  ).toBeVisible()

  const kept = await page.evaluate(async () => {
    const paths: string[] = []
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) {
        paths.push(new URL(request.url).pathname)
      }
    }
    return paths
  })
  expect(kept).toContain("/")
  expect(kept.some((path) => path.endsWith(".js"))).toBe(true)
  expect(kept.filter((path) => path.startsWith("/api"))).toEqual([])

  await context.setOffline(true)
  await page.goto("/calendar")
  await expect(page.getByRole("alert")).toContainText("Could not load from the server")
  await context.setOffline(false)
})
