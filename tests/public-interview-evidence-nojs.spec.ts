import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false, serviceWorkers: "block" });

test("public interview-results lesson shows comparable evidence and opens its optional self-check natively", async ({ page }) => {
  const response = await page.goto("/learn/behavioral-interviews/results-and-reflection");
  expect(response?.status()).toBe(200);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href", /\/learn\/behavioral-interviews\/results-and-reflection$/,
  );
  await expect(page.getByRole("heading", { level: 1, name: "Results, evidence and reflection" })).toBeVisible();

  const worked = page.locator('section[aria-labelledby="worked"]');
  await expect(worked.getByRole("heading", { name: "Worked example: Check an interview claim against a booking log" })).toBeVisible();
  await expect(worked.getByRole("listitem")).toHaveCount(5);
  await expect(worked.getByText(/Week 1: 6 of 8 confirmed on time \(75%\)\. Week 2: 5 of 6 \(about 83%\)/)).toBeVisible();
  await expect(worked.getByText(/two differently sized batches cannot isolate the checklist’s effect/)).toBeVisible();

  const practice = page.locator("#practice");
  await expect(practice.getByText(/^Optional evidence check:/)).toBeVisible();
  const score = practice.getByText(/Aim for 4\/4 before using this pattern in an interview/);
  await expect(score).toBeHidden();
  await practice.locator("summary").filter({ hasText: /^Check your own work$/ }).click();
  await expect(score).toBeVisible();
  await expect(practice.getByText(/It is not scored and does not count towards your progress/)).toBeVisible();
  await expect(page.locator("#checkpoint")).toBeVisible();
});
