import { expect, openSection, rowAction, test } from "./helpers"

test("a book is logged, edited and removed", async ({ page }) => {
  await page.goto("/")
  await openSection(page, "Records")
  await page.getByRole("navigation", { name: "Records" }).getByRole("link", { name: "Reading" }).click()
  await page.getByRole("button", { name: "+ Add Book" }).click()

  const dialog = page.getByRole("dialog", { name: "Add Book" })
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled()
  await dialog.getByLabel("Title").fill("Charlotte's Web")
  await dialog.getByLabel("Author").fill("E. B. White")
  await dialog.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("region", { name: "Reading" })).toContainText("E. B. White")

  await rowAction(page, "Charlotte's Web", "Edit")
  const edit = page.getByRole("dialog", { name: "Edit Book" })
  await edit.getByLabel("Finished").fill("2026-09-05")
  await edit.getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("region", { name: "Finished" })).toContainText("Charlotte's Web")

  await rowAction(page, "Charlotte's Web", "Remove")
  await expect(page.getByText("No books yet.")).toBeVisible()
})
