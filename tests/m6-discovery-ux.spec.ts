import { expect, test, type Page } from "@playwright/test";

async function dismissCookieChoices(page: Page) {
  const banner = page.getByRole("region", { name: "Cookie choices" });
  // Consent UI mounts after hydration, so give it a bounded chance to appear.
  // If it appears, exercise the real Reject all action and wait until it no longer
  // intercepts the discovery controls. If consent was already recorded, continue.
  const appeared = await banner.waitFor({ state: "visible", timeout: 3_000 }).then(() => true).catch(() => false);
  if (appeared) {
    await banner.getByRole("button", { name: "Reject all" }).click();
    await expect(banner).toBeHidden();
  }
}

test.describe("M6 discovery UX and initial acquisition", () => {
  test("exposes M5 deterministic facets without creating a new indexable filter surface", async ({ page }) => {
    await page.goto("/scholarships?level=postgraduate&field=engineering&funding=full&kind=scholarship");

    await expect(page.getByRole("combobox", { name: "Study level", exact: true })).toHaveValue("postgraduate");
    await expect(page.getByRole("combobox", { name: "Field", exact: true })).toHaveValue("engineering");
    await expect(page.getByRole("combobox", { name: "Funding", exact: true })).toHaveValue("full");
    await expect(page.getByRole("combobox", { name: "Opportunity type", exact: true })).toHaveValue("scholarship");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/scholarships$/);
  });

  test("makes active filters removable and offers a full reset", async ({ page }) => {
    await page.goto("/scholarships?q=engineering&level=postgraduate&funding=full");

    const filters = page.getByLabel("Active filters");
    await expect(filters).toBeVisible();
    await expect(filters.getByRole("link", { name: /remove search: engineering/i })).toBeVisible();
    await expect(filters.getByRole("link", { name: /remove postgraduate/i })).toBeVisible();
    await expect(filters.getByRole("link", { name: /remove fully funded/i })).toBeVisible();
    await expect(filters.getByRole("link", { name: "Clear all" })).toHaveAttribute("href", "/scholarships");
  });

  test("provides useful recovery paths for an empty discovery state", async ({ page }) => {
    await page.goto("/scholarships?q=qxvzzplmokn742");

    await expect(page.getByRole("heading", { name: "Nothing matches that yet" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Clear all filters" })).toHaveAttribute("href", "/scholarships");
    await expect(page.getByRole("navigation", { name: "Explore other funding" }).getByRole("link", { name: "All opportunities" })).toHaveAttribute("href", "/opportunities");
    await expect(page.getByRole("link", { name: "Fellowships", exact: true })).toHaveAttribute("href", "/fellowships");
    await expect(page.getByRole("link", { name: "Grants", exact: true })).toHaveAttribute("href", "/grants");
  });

  test("shares only supported discovery state with organic attribution", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value: string) => {
            (window as Window & { __m6Copied?: string }).__m6Copied = value;
          },
        },
      });
    });
    await page.goto("/scholarships?q=engineering&field=computing&unknown=do-not-share");
    await dismissCookieChoices(page);

    const share = page.getByRole("button", { name: "Share this search" });
    await expect(share).toBeVisible();
    // Center the real control in the viewport so the sticky public header cannot
    // overlap its hit target on mobile while still performing a normal pointer click.
    await share.evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest" }));
    await share.click();
    await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
    const copied = await page.evaluate(() => (window as Window & { __m6Copied?: string }).__m6Copied ?? "");
    const shared = new URL(copied);
    expect(shared.pathname).toBe("/scholarships");
    expect(shared.searchParams.get("q")).toBe("engineering");
    expect(shared.searchParams.get("field")).toBe("computing");
    expect(shared.searchParams.get("unknown")).toBeNull();
    expect(shared.searchParams.get("utm_source")).toBe("share");
    expect(shared.searchParams.get("utm_medium")).toBe("organic");
    expect(shared.searchParams.get("utm_campaign")).toBe("discovery");
  });

  test("keeps the discovery controls usable on a mobile viewport", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/scholarships");
    await dismissCookieChoices(page);

    const main = page.locator("main");
    await expect(main.getByRole("searchbox", { name: "Search scholarships", exact: true })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Your nationality", exact: true })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Study in", exact: true })).toBeVisible();
    await main.getByText("More filters", { exact: true }).click();
    await expect(main.getByRole("combobox", { name: "Study level", exact: true })).toBeVisible();
    await expect(main.getByRole("combobox", { name: "Opportunity type", exact: true })).toBeVisible();
    await expect(main.getByRole("button", { name: "Share this search" })).toBeVisible();
  });
});
