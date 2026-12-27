import { expect, openSettings, test } from "./helpers"

const PASSWORD = "correct horse battery"

test("sign-in is turned on, asked for, and turned off again", async ({ page, playwright, baseURL }) => {
  await page.goto("/")
  await openSettings(page)
  await page.getByRole("main").getByRole("link", { name: "Sign-in" }).click()

  await page.getByLabel("New password", { exact: true }).fill(PASSWORD)
  await page.getByLabel("Repeat new password").fill(PASSWORD)
  await page.getByRole("button", { name: "Turn on sign-in" }).click()
  await expect(page.getByRole("button", { name: "Sign out of this browser" })).toBeVisible()

  // Changes and uploads still work with a session.
  await page.getByRole("button", { name: "Make a token" }).click()
  await expect(page.getByText("Copy it now.")).toBeVisible()

  // Another client gets nothing, downloads included.
  const stranger = await playwright.request.newContext({ baseURL })
  const [student] = await (await page.request.get("/api/students")).json()
  expect((await stranger.get("/api/students")).status()).toBe(401)
  expect((await stranger.get(`/api/export/backup?family_id=${student.family_id}`)).status()).toBe(401)
  await stranger.dispose()
  expect((await page.request.get(`/api/export/backup?family_id=${student.family_id}`)).status()).toBe(200)

  await page.getByRole("button", { name: "Sign out of this browser" }).click()
  await expect(page.getByRole("heading", { name: "Sign in to Kayledex" })).toBeVisible()
  await page.getByLabel("Password").fill("not the password")
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByRole("alert")).toHaveText("That password is not right.")
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible()

  await page.goto("/settings/sign-in")
  await page.getByLabel("Password, to turn sign-in off").fill(PASSWORD)
  await page.getByRole("button", { name: "Turn off sign-in" }).click()
  await expect(page.getByRole("button", { name: "Turn on sign-in" })).toBeVisible()
})
