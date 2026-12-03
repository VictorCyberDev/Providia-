import { expect, test } from "@playwright/test";
const path = "/opportunities/runtime-share-synthetic-award";

test("copies only the canonical public award URL and preserves account and provider actions", async ({ page, baseURL }) => {
  const calls: string[] = [];
  await page.exposeFunction("recordSyntheticClipboard", (value: string) => { calls.push(value); });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (value: string) => (window as Window & { recordSyntheticClipboard?: (link: string) => Promise<void> }).recordSyntheticClipboard!(value) },
    });
  });
  const expected = new URL(path, baseURL).href;
  expect((await page.goto(path + "?utm_source=fixture&session=synthetic#documents"))?.status()).toBe(200);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", expected);
  await page.getByText("Share this scholarship", { exact: true }).click();
  await expect(page.getByLabel("Public scholarship link")).toHaveValue(expected);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.locator("details").filter({ hasText: "Share this scholarship" }).getByRole("status")).toContainText("Link copied.");
  expect(calls).toEqual([expected]);
  await expect(page.getByRole("link", { name: "View official provider page" }).first()).toHaveAttribute("href", "https://provider.invalid/official-scholarship");
  await expect(page.getByRole("link", { name: "Create a free account to save this scholarship" }).first()).toHaveAttribute("href", "/signup");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("native details expose a selectable canonical URL and no dead copy button", async ({ page, baseURL }) => {
    expect((await page.goto(path + "?utm_source=fixture"))?.status()).toBe(200);
    await page.getByText("Share this scholarship", { exact: true }).click();
    const link = page.getByLabel("Public scholarship link");
    await expect(link).toBeVisible();
    await expect(link).toHaveValue(new URL(path, baseURL).href);
    await expect(link).toHaveAttribute("readonly", "");
    await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  });
});
