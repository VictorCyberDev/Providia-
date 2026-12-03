import { expect, test } from "@playwright/test";

test("expressive landing gives public paths to funding, lessons and careers without a gate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const hero = page.getByTestId("expressive-hero");
  await expect(hero.getByRole("heading", { level: 1 })).toContainText("Build skills");
  await expect(hero.getByRole("link", { name: "Browse scholarships" })).toHaveAttribute("href", "/scholarships");
  await expect(hero.getByRole("link", { name: /Explore a career/ })).toHaveAttribute("href", "/careers");
  const fits = await hero.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
  await hero.getByRole("link", { name: /Build a skill/ }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByTestId("expressive-learn").getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("search", { name: "Find a course" })).toBeVisible();
});

test("public Opportunities, Career and Pricing remain open and mobile-friendly", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [path, id] of [
    ["/opportunities", "expressive-opportunities"],
    ["/careers", "expressive-career-route"],
    ["/pricing", "expressive-pricing"],
  ]) {
    const response = await page.goto(path);
    expect(response?.ok(), path).toBe(true);
    await expect(page.getByTestId(id), path).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), path).toBe(true);
  }
});
