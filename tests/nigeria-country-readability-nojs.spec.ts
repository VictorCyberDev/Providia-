import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("Nigeria scholarship guidance is visible and links to its official references without JavaScript", async ({ page }) => {
  const path = "/scholarships/nigeria";
  expect((await page.goto(path))?.status()).toBe(200);
  const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
  expect(new URL(canonical!).pathname).toBe(path);
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "compare admission and enrolment" }).click();
  expect(new URL(page.url()).hash).toBe("#compare-local-undergraduate-awards");
  const comparison = page.getByRole("region", { name: "Already admitted or already studying?" });
  await expect(comparison).toBeVisible();
  await expect(comparison.getByRole("link", { name: "Female Scholars Foundation FAQ" })).toHaveAttribute("href", "https://femalescholars.org/faq/");
  await expect(comparison.getByRole("link", { name: "WAAW Foundation criteria" })).toHaveAttribute("href", "https://waawfoundation.org/scholarship/");
  await expect(comparison).toContainText("do not indicate that applications are open");
});
