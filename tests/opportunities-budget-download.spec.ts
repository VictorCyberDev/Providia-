import { expect, test } from "@playwright/test";

const asset = "/downloads/scholarship-cost-comparison.csv";

test.use({ javaScriptEnabled: false });

test("offers a native unsigned-in funding comparison download", async ({ page }) => {
  const root = await page.goto("/opportunities");
  expect(root?.ok()).toBe(true);
  const panel = page.getByRole("region", { name: "Compare what each scholarship would actually cover" });
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("A blank amount means you still need to check it");
  await expect(panel).toContainText("No account or upload needed");
  const link = panel.getByRole("link", { name: "Download the scholarship cost comparison (CSV)" });
  await expect(link).toHaveAttribute("href", asset);
  await expect(link).toHaveAttribute("download", "providia-scholarship-cost-comparison.csv");
  const pending = page.waitForEvent("download");
  await link.focus();
  await page.keyboard.press("Enter");
  const file = await pending;
  expect(file.suggestedFilename()).toBe("providia-scholarship-cost-comparison.csv");
  const response = await page.request.get(asset);
  expect(response.ok()).toBe(true);
  const csv = await response.text();
  expect(csv).toContain("Item,Option A,Option B,How to fill this row");
  expect(csv).toContain("Estimated funding gap");
  expect(csv).toContain("Amount due before funding arrives");
  expect(csv).not.toMatch(/(?:^|,)\s*[=+@-]/m);
});
