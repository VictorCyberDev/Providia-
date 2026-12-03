import { expect, test } from "@playwright/test";

test("public first-use home exposes browsing, free account and learning without a blocking intro", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Find opportunities. Build your skills. Move forward." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse opportunities", exact: true }).first()).toHaveAttribute("href", "/opportunities");
  await expect(page.getByRole("link", { name: "Create a free account", exact: true }).first()).toHaveAttribute("href", "/signup");
  await expect(page.getByRole("link", { name: "Explore learning and Paths", exact: true })).toHaveAttribute("href", "/learn");
  await expect(page.getByTestId("cold-open")).toHaveCount(0);
});

test("the TKA 2027 canonical page reports closure and offers an ungated source", async ({ page }) => {
  const path = "/opportunities/tka-solid-foundations-2027-nigerian-scholarship";
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  await expect(page.getByText("Provider reports applications closed", { exact: true })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(path + "$"));
  await expect(page.getByRole("link", { name: "Check official status" })).toHaveAttribute("href", "https://tkasolidfoundations.org/scholarships/2027-nigerian-scholarship");
  await expect(page.getByRole("link", { name: "Apply now", exact: true })).toHaveCount(0);
});
