import { expect, test } from "@playwright/test"

test("the app can be installed", async ({ page }) => {
  await page.goto("/")
  const href = await page.locator('link[rel="manifest"]').getAttribute("href")
  const response = await page.request.get(href!)
  expect(response.headers()["content-type"]).toContain("application/manifest+json")
  const manifest = await response.json()
  expect(manifest.display).toBe("standalone")
  for (const icon of manifest.icons) {
    const image = await page.request.get(icon.src)
    expect(image.headers()["content-type"]).toBe("image/png")
  }
})
