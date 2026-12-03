import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

const routes = [
  { key: "home", path: "/", section: "expressive-hero" },
  { key: "opportunities", path: "/opportunities", section: "expressive-opportunities" },
  { key: "career", path: "/careers", section: "expressive-career-route" },
  { key: "pricing", path: "/pricing", section: "expressive-pricing" },
] as const;

for (const route of routes) {
  test(`public ${route.key}: signed-out release evidence`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await seed(page, "signedout", { theme: "light" });
    const response = await page.goto(route.path);
    expect(response?.ok(), route.path).toBe(true);
    await expect(page.getByTestId(route.section)).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.evaluate(async () => { await document.fonts.ready; });
    const fits = await page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
    expect(fits, `${route.key} must not overflow horizontally`).toBe(true);
    await page.screenshot({ path: info.outputPath(`public-${route.key}-${info.project.name}.png`), animations: "disabled", fullPage: true });
  });
}
