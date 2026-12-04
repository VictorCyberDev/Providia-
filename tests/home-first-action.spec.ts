import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

for (const trial of [false, true]) {
  test(`Home shows the next step and deadlines before the ${trial ? "Plus trial" : "install"} offer`, async ({ page }) => {
    await seed(page, "chidera");
    await page.evaluate((trialUsed) => {
      const key = "pv:state:v2";
      const state = JSON.parse(localStorage.getItem(key) ?? "{}") as { plan: { tier: string; trialUsed?: boolean } };
      state.plan = { ...state.plan, tier: "free", trialUsed };
      localStorage.setItem(key, JSON.stringify(state));
    }, !trial);
    await page.goto("/app");
    const home = page.getByTestId("mission-control");
    const next = home.getByTestId("expressive-home-next");
    const offer = trial ? home.getByTestId("trial-card") : home.getByRole("region", { name: "Install the app" });
    await expect(next.getByRole("heading", { name: "Your next step" })).toBeVisible();
    await expect(next.getByRole("link").or(next.getByRole("button")).first()).toBeVisible();
    await expect(offer).toBeVisible();
    const orderedHeadings = await home.locator("h2").allTextContents();
    expect(orderedHeadings.indexOf("Your next step")).toBeGreaterThanOrEqual(0);
    expect(orderedHeadings.indexOf("Closing soon")).toBeGreaterThan(orderedHeadings.indexOf("Your next step"));
    const control = await offer.elementHandle();
    try {
      expect(await home.getByRole("heading", { name: "Closing soon" }).evaluate(
        (heading, banner) => (heading.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
        control,
      )).toBe(true);
    } finally {
      await control.dispose();
    }
    await expect(offer.getByRole("button", { name: trial ? "Start my free week" : "Install", exact: true })).toBeVisible();
  });
}
