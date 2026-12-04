import { expect, test } from "@playwright/test";

/** Auth page smoke tests. No real Google account or production credentials are used. */
test.describe("M04 country signup UX", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.removeItem("pv:state:v2");
      window.sessionStorage.removeItem("pv:signup");
    });
  });

  test("old ?chooser=1 deep link never automatically starts Google OAuth", async ({ page }) => {
    const attempted: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (/\/auth\/v1\/authorize\?|accounts\.google\.com\/o\/oauth2/i.test(url)) attempted.push(url);
    });
    await page.goto("/signup?chooser=1");
    await expect(page.getByTestId("signup-country-first")).toBeVisible();
    await expect(page).toHaveURL(/\/signup\?chooser=1/);
    // An untrusted URL must not start an OAuth handshake before user interaction.
    expect(attempted).toEqual([]);
  });

  test("IP-suggested country cannot advance email signup", async ({ page }) => {
    await page.addInitScript(() => {
      window.sessionStorage.setItem("pv:signup", JSON.stringify({
        method: "email", country: "NG", countrySource: "ip",
        fullName: "", email: "", phone: "", passwordHash: null,
        level: "", isAdult: true, terms: false,
        optional: { personalise: false, aiProfile: false, anonImprove: false, reminders: false },
      }));
    });
    await page.goto("/signup/email");
    await expect(page.getByTestId("signup-country-requirement")).toContainText("Required:");
    await page.getByTestId("details-continue").click();
    await expect(page.getByTestId("signup-country-requirement").getByRole("alert")).toContainText("Select or confirm your country");
    await expect(page).toHaveURL(/\/signup\/email/);
  });

  test("Google completion cannot be opened from a forged draft without a provider session", async ({ page }) => {
    await page.goto("/signup/google");
    await expect(page).toHaveURL(/\/(login|signup)(?:\?|$)/);
  });

  test("country completion endpoint rejects cross-site changes before touching persistence", async ({ request }) => {
    const response = await request.post("/api/profile/signup-completion", {
      headers: { Origin: "https://untrusted.example", "Content-Type": "application/json" },
      data: { country: "NG", countrySource: "manual", terms: true },
    });
    expect(response.status()).toBe(403);
  });
});
