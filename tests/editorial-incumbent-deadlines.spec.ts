import { expect, test } from "@playwright/test";

const threePages = [
  ["epfl-excellence-fellowships", /EPFL Master Excellence Fellowships/, [/March round is still available for admission but not for this fellowship/, /three academic referees/]],
  ["kaust-fellowship-fall", /KAUST Fellowship/, [/listed Round 2 deadline is 3 January 2027, marked tentative/]],
  ["radboud-scholarship-programme", /Radboud Scholarship Programme/, [/submit by 31 January 2027 at 23:59 CET/i, /14 February 2027 at 23:59 CET/, /€100 September admissions handling fee/]],
] as const;

for (const [slug, heading, requirements] of threePages) {
  test(slug + " keeps its canonical and shows provider-backed facts", async ({ page }) => {
    const canonical = "/opportunities/" + slug;
    expect((await page.goto(canonical, { waitUntil: "domcontentloaded" }))?.status()).toBe(200);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(canonical + "$"));
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    for (const marker of requirements) await expect(page.getByText(marker).first()).toBeVisible();
    await expect(page.getByText(/Check the provider’s official instructions for any admissions fee/)).toBeVisible();
    if (slug === "kaust-fellowship-fall") {
      await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Deadline not confirmed/);
      await expect(page.locator("#timeline").getByText("Check with provider")).toBeVisible();
      await expect(page.locator("#timeline").getByText("Closes", { exact: true })).toHaveCount(0);
      await expect(page.getByText("This scholarship has closed")).toHaveCount(0);
    }
  });
}
