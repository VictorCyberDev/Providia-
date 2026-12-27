import { expect, test, type Page } from "@playwright/test";

async function mockDetectedCountry(page: Page, country: string | null) {
  await page.route("**/api/geo", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ country }) }),
  );
}

test.describe("signup country confirmation", () => {
  test("an IP-derived country is presented as a suggestion until confirmed", async ({ page }) => {
    await mockDetectedCountry(page, "NG");
    await page.goto("/signup");
    await expect(page.getByText("Suggested: Nigeria")).toBeVisible();
    const confirm = page.getByTestId("country-confirm");
    await expect(confirm).toBeVisible();
    await confirm.click();
    await expect(page.getByText(/Studying from/)).toBeVisible();
    await expect(page.getByTestId("country-confirm")).toHaveCount(0);
  });

  test("email signup cannot proceed until the suggested country is confirmed", async ({ page }) => {
    await mockDetectedCountry(page, "NG");
    await page.goto("/signup/email");
    await page.getByLabel("Full name").fill("Country Test");
    await page.getByLabel("Email", { exact: true }).fill("country.test@example.com");
    await page.getByLabel("Phone number").fill("8035550199");
    await page.getByLabel("Password", { exact: true }).fill("river-lantern-copper-72");
    await page.getByTestId("details-continue").click();

    await expect(page).toHaveURL(/\/signup\/email/);
    await expect(page.getByText("Confirm or choose your country before continuing.")).toBeVisible();

    await page.getByTestId("country-confirm").click();
    await page.getByTestId("details-continue").click();
    await expect(page).toHaveURL(/\/signup\/checks/);
  });

  test("manual country selection is an affirmative choice", async ({ page }) => {
    await mockDetectedCountry(page, null);
    await page.goto("/signup");
    await page.getByTestId("country-change").click();
    await page.getByPlaceholder("Search countries").fill("Nigeria");
    await page.getByRole("button", { name: /^Nigeria/ }).first().click();
    await expect(page.getByText(/Studying from/)).toBeVisible();
    await expect(page.getByTestId("country-confirm")).toHaveCount(0);
  });
});
