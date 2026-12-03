import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

test.skip(process.env.M06_FIXTURE_BROWSER !== "1", "Requires the isolated single-course M06 fixture");

test("draft-only lesson has keyboard text equivalent, safe exercise download and no completion claim", async ({ page, request }) => {
  await seed(page, "signedout");
  const slug = "verify-one-scholarship-deadline";
  const course = await page.goto(`/learn/${slug}`);
  expect(course?.ok()).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Verify One Scholarship Deadline Against Its Official Cycle");
  await expect(page.getByText("An accepted project is required to complete this course.")).toBeVisible();

  const res = await page.goto(`/learn/${slug}/identify-the-cycle`);
  expect(res?.ok()).toBe(true);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pin the applicant route and cycle");
  await expect(page.getByRole("img", { name: /Three-step evidence flow/ })).toBeVisible();
  const textAlternative = page.getByText("Full diagram description (text-only)", { exact: true });
  await textAlternative.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Step 1: Pin cycle and applicant route/)).toBeVisible();

  await expect(page.getByText(/Plain-text practice sources/)).toBeVisible();
  const help = page.getByText("Guidance if you are stuck", { exact: true });
  await help.focus();
  await page.keyboard.press("Enter");
  const download = page.getByRole("link", { name: "Download the synthetic source-log CSV" });
  await expect(download).toBeVisible();
  const href = "/course-assets/scholarship-deadline-triage/practice-sources.csv";
  await expect(download).toHaveAttribute("href", href);
  const csv = await request.get(href);
  expect(csv.ok()).toBe(true);
  expect(await csv.text()).toContain("E,Northbank,2027,numeric-offset scenario,provider-rules,2027-01-12 00:30,UTC+02:00");

  await expect(page.getByText(/not scored and does not count towards your progress/)).toBeVisible();
  await expect(page.locator("#checkpoint").getByText(/Progress tracking is not available here/)).toBeVisible();
  await expect(page.locator("#checkpoint form")).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const results = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.filter(({ impact }) => impact === "serious" || impact === "critical").map(({ id }) => id)).toEqual([]);
});
