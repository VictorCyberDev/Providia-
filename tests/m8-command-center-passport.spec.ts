import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

const PRIORITY = /^(Focus first|Worth reviewing|Check details first|Add your details first|Not prioritized|Submitted)$/;
const ELIGIBILITY = /^(Eligible on confirmed checks|Not eligible on confirmed checks|Need more information|Needs review|Warning listing)/;

test.describe("M8 Application Passport + Funding Command Center", () => {
  test("funding command center keeps priority private and separates it from readiness", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/applications");

    await expect(page.getByTestId("funding-command-center")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your funding targets, ordered privately" })).toBeVisible();
    await expect(page.getByText("It is not a prediction of winning.")).toBeVisible();
    await expect(page.getByTestId("command-priority").first()).toHaveText(PRIORITY);
    await expect(page.getByTestId("command-eligibility").first()).toHaveText(ELIGIBILITY);
    await expect(page.getByText(/% ready/).first()).toBeVisible();
  });

  test("Opportunity Passport exposes only a safe shareable summary", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/passport");

    const passport = page.getByRole("region", { name: "What becomes public" });
    await expect(page.getByRole("heading", { name: "Opportunity Passport" })).toBeVisible();
    await expect(passport).toBeVisible();
    await expect(passport).toContainText("Readiness:");
    await expect(passport).toContainText("Matches:");
    await expect(passport).toContainText("Strongest area:");
    await expect(passport).toContainText("Never shown: email, full name, school, documents, grades, or what you applied to.");
    await expect(passport).not.toContainText("chidera@example.com");
    await expect(passport).not.toContainText("Passport data page");
    await expect(passport).not.toContainText("chance of winning");
  });
});
