import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

const FIT = /^(Strong fit|Good fit|Mixed fit|Limited fit|Fit needs more info|Not eligible)$/;
const PRIORITY = /^(Focus first|Worth reviewing|Check details first|Add your details first|Not prioritized)$/;

test.describe("M7 intelligence UX", () => {
  test("signed-in Radar presents qualitative fit and private priority, not a probability", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app");

    const radar = page.getByTestId("radar");
    await expect(radar).toBeVisible();
    await expect(page.getByTestId("radar-priority")).toHaveText(PRIORITY);
    await expect(page.getByTestId("radar-fit")).toBeVisible();
    await expect(page.getByTestId("radar-fit")).toHaveText(FIT);
    await expect(page.getByTestId("radar-fit")).not.toContainText("%");

    await radar.getByRole("link", { name: "See why" }).click();
    await expect(page.getByRole("heading", { name: "Why you’re seeing this" })).toBeVisible();
    await expect(page.getByTestId("why-fit")).toBeVisible();
    await expect(page.getByTestId("why-fit")).toHaveText(FIT);
    await expect(page.getByTestId("why-fit")).not.toContainText("%");
    await expect(page.getByTestId("why-eligibility")).toBeVisible();
  });

  test("signed-out opportunity pages do not expose private fit or priority intelligence", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto("/scholarships");
    await expect(page.getByTestId("radar-fit")).toHaveCount(0);
    await expect(page.getByTestId("radar-priority")).toHaveCount(0);
    await expect(page.getByTestId("why-fit")).toHaveCount(0);
  });
});
