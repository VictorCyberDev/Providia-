import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

const PRIORITY = /^(Focus first|Worth reviewing|Check details first|Add your details first|Not prioritized|Submitted)$/;
const ELIGIBILITY = /^(Eligible on confirmed checks|Not eligible on confirmed checks|Need more information|Needs review|Warning listing|Source confirmation pending|Deadline has passed)/;

test.describe("M8 Application Passport + Funding Command Center", () => {
  test("funding command center keeps priority private and separates it from readiness", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/applications");

    await expect(page.getByTestId("funding-command-center")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your funding targets, ordered privately" })).toBeVisible();
    await expect(page.getByText("It is not a prediction of winning.")).toBeVisible();
    await expect(page.getByTestId("command-priority").first()).toHaveText(PRIORITY);
    await expect(page.getByTestId("command-eligibility").first()).toHaveText(ELIGIBILITY);
    const readiness = page.getByText(/^\d+% ready$/).first();
    await expect(readiness).toBeVisible();
    const readinessText = await readiness.innerText();
    expect(Number.parseInt(readinessText, 10)).toBeLessThanOrEqual(100);
    const progress = page.getByRole("progressbar", { name: /Application readiness:/ }).first();
    expect(Number(await progress.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(100);
  });

  test("application passport reports reusable evidence without validation claims", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/application-passport");

    const passport = page.getByTestId("application-passport");
    await expect(passport).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your reusable application evidence" })).toBeVisible();
    await expect(passport.getByText("Student ID", { exact: true })).toBeVisible();
    await expect(passport.getByText("Passport data page", { exact: true })).toBeVisible();
    await expect(passport).toContainText("Ready means present — not verified, accepted, or guaranteed");
    await expect(passport).not.toContainText("chance of winning");
  });
});
