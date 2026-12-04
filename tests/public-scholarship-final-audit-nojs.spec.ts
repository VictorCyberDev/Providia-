import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false, serviceWorkers: "block" });

test("public scholarship final audit explains separate deadlines and has a native ungraded self-check", async ({ page }) => {
  const lesson = "/learn/scholarship-application-mastery/final-audit-and-submission";
  const response = await page.goto(lesson);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(new RegExp(lesson + "$"));
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(lesson + "$"));
  await expect(page.getByRole("heading", { level: 1, name: "The final audit and submission" })).toBeVisible();

  const worked = page.locator('section[aria-labelledby="worked"]');
  await expect(worked.getByRole("heading", { name: /Running the audit on submission eve/ })).toBeVisible();
  await expect(worked.getByText(/22:15 WAT.*15:00 WAT/)).toBeVisible();
  await expect(worked.getByText(/Draft saved.*Link sent.*neither confirms receipt/)).toBeVisible();

  const practice = page.locator("#practice");
  await expect(practice.getByText(/Optional fictional replay:.*2,000,001 bytes/)).toBeVisible();
  const answerKey = practice.getByText(/the file is one byte over the exact cap/);
  await expect(answerKey).toBeHidden();
  await practice.locator("summary").filter({ hasText: /^Check your own work$/ }).click();
  await expect(answerKey).toBeVisible();
  await expect(practice.getByText(/It is not scored and does not count towards your progress/)).toBeVisible();

  const checkpoint = page.locator("#checkpoint");
  await expect(checkpoint).toBeVisible();
  await expect(checkpoint.getByText(/Which pass would catch the applicant's name spelled differently on the transcript and the passport/)).toBeVisible();
});
