import { expect, test } from "./helpers"

test("a family's backup is checked and then added as a new family", async ({ page }) => {
  await page.goto("/")
  const [student] = await (await page.request.get("/api/students")).json()
  const backup = await page.request.get(`/api/export/backup?family_id=${student.family_id}`)
  const families = async () => (await (await page.request.get("/api/families")).json()).length
  const before = await families()

  await page.goto("/settings/data")
  await page.getByLabel("A family's export from Kayledex").setInputFiles({
    name: "homeschool-backup.zip",
    mimeType: "application/zip",
    buffer: await backup.body(),
  })
  await expect(page.getByText("A family with this name is already here.")).toBeVisible()
  expect(await families()).toBe(before)

  await page.getByRole("button", { name: "Import this family" }).click()
  await expect(page.getByRole("status")).toHaveText("Imported.")
  expect(await families()).toBe(before + 1)
})
