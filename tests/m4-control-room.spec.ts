import { expect, test } from "@playwright/test";

test.describe("M4 control room", () => {
  test("renders the protected operating surface without inventing live data when Supabase is offline", async ({ page }) => {
    await page.goto("/admin/control-room");
    await expect(page.getByRole("heading", { level: 1, name: "Control Room" })).toBeVisible();
    await expect(page.getByText("Milestone 4")).toBeVisible();
    await expect(page.getByText("Control Room data appears when Providia is connected to Supabase.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Control Room" })).toHaveAttribute("aria-current", "page");
  });
});
