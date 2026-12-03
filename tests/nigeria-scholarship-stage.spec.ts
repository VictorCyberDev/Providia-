import { expect, test } from "@playwright/test";

const path = "/scholarships/nigeria";
const heading = "Already admitted or already studying?";
const fragment = "#compare-local-undergraduate-awards";

async function checkCanonical(page: import("@playwright/test").Page, baseURL: string | undefined) {
  const c = page.locator('link[rel="canonical"]');
  await expect(c).toHaveCount(1);
  await expect(c).toHaveAttribute("href", new URL(path, baseURL).href);
}
test("renders the evidence on the existing canonical hub at narrow and wide widths", async ({ page, baseURL }) => {
  expect((await page.goto(path))?.status()).toBe(200);
  await checkCanonical(page, baseURL);
  const parent = page.getByRole("region", { name: heading });
  await expect(parent).toBeVisible();
  await expect(parent.getByText("Waiting for an offer")).toBeVisible();
  await expect(parent.getByText("Have an offer")).toBeVisible();
  await expect(parent.getByText("Already enrolled")).toBeVisible();
  await expect(parent.getByRole("link", { name: /Female Scholars Foundation FAQ/ })).toHaveAttribute("href", "https://femalescholars.org/faq/");
  await expect(parent.getByRole("link", { name: /WAAW Foundation criteria/ })).toHaveAttribute("href", "https://waawfoundation.org/scholarship/");
  await expect(parent).toContainText("do not indicate that applications are open");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.getByRole("link", { name: "compare admission and enrolment" }).click();
  await expect(page).toHaveURL(new RegExp(fragment + "$"));
  expect((await page.goto("/scholarships/canada"))?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: heading })).toHaveCount(0);
  expect((await page.goto("/scholarships"))?.status()).toBe(200);
  expect((await page.goto("/scholarships/for/undergraduate"))?.status()).toBe(200);
});
test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false });
  test("keeps the comparison and jump readable", async ({ page, baseURL }) => {
    expect((await page.goto(path))?.status()).toBe(200);
    await checkCanonical(page, baseURL);
    await page.getByRole("link", { name: "compare admission and enrolment" }).click();
    await expect(page).toHaveURL(new RegExp(fragment + "$"));
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  });
});
