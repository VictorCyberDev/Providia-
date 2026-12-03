import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("expressive practice map stays legible and matches reading order without JavaScript", async ({ page }) => {
  const response = await page.goto("/learn/personal-statements/specific-claims#claim-audit-map");
  expect(response?.status()).toBe(200);
  await expect(page.locator("#checkpoint")).toBeVisible();
  const map = page.locator("#claim-audit-map");
  await expect(map).toBeVisible();
  const steps = map.getByRole("listitem");
  await expect(steps).toHaveCount(4);
  for (const [i,label] of ["Find the record","Pick the right unit","Check the leap","Write a smaller claim"].entries()) {
    await expect(steps.nth(i)).toContainText(label);
    const box = await steps.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  }
  await expect(map.getByRole("list", { name: "Claim audit steps" })).toBeVisible();
  // A browser fragment followed without JavaScript must land below the sticky site header.
  const position = await map.boundingBox();
  expect(position?.y).toBeGreaterThanOrEqual(64);
  expect(position?.y).toBeLessThan(page.viewportSize()!.height);
  await page.screenshot({ path: `artifacts/claim-audit-map-${test.info().project.name}.png`, animations: "disabled" });
});

 test("invalid lesson stays a real HTTP 404 without scripts", async ({ page }) => {
  const response = await page.goto("/learn/personal-statements/not-an-actual-lesson");
  expect(response?.status()).toBe(404);
  await expect(page.locator("#claim-audit-map")).toHaveCount(0);
});
