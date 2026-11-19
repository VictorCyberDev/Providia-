import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

test("unofficial international draft remains labeled in print PDF", async ({ page }) => {
  await seed(page, "chidera");
  await page.goto("/app/letters/new?app=app_delta");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Filter universities by country").selectOption("GB");
  await page.getByLabel("Your university").fill("University of Oxford");
  await page.getByRole("listbox", { name: "Universities available for typed recommendation drafts" })
    .getByRole("button", { name: /University of Oxford/ }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByPlaceholder("e.g. Dr. Okeke").fill("Referee Example");
  await page.getByRole("button", { name: "Next" }).click();
  for (let i = 1; i < 6; i++) {
    const field = page.locator("textarea").first();
    if (!(await field.inputValue())) await field.fill("Draft notes for referee review.");
    await page.getByRole("button", { name: /^(Next|Skip|Write the draft)$/ }).click();
  }
  const paper = page.locator("article.pv-paper").first();
  await expect(paper.getByTestId("unofficial-draft-notice")).toContainText("not issued or endorsed by a university");
  await expect(paper.locator("[data-letterhead]")).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(paper.getByTestId("unofficial-draft-notice")).toBeVisible();
  const pdf = await page.pdf({ format: "A4", printBackground: true });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
});
