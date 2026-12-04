import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { getOpportunities } from "../src/data";
import { scholarshipIntentMetadata } from "../src/lib/seo";

test.describe("scholarship search-to-signup journey", () => {
  test("runtime scholarship snippets use source-backed award facts, a canonical and a deadline", () => {
    const opportunity = getOpportunities().find((item) => item.deadline && item.amountText && item.trust !== "warning");
    expect(opportunity).toBeTruthy();
    const path = "/opportunities/" + opportunity!.slug;
    const result = scholarshipIntentMetadata(opportunity!, path);
    expect(String(result.title)).toMatch(/Deadline & Eligibility/);
    expect(String(result.description)).toContain("Apply by");
    expect(result.alternates?.canonical).toBe(path);
    expect(String(result.description).length).toBeLessThanOrEqual(158);
  });

  test("the live opportunities index remains crawlable and leads to scholarships and signup", async ({ page }) => {
    const response = await page.goto("/opportunities", { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Find an opportunity worth preparing for" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse every scholarship" })).toHaveAttribute("href", "/scholarships");
    await expect(page.getByRole("link", { name: "Create a free readiness workspace" })).toHaveAttribute("href", /\/signup\?/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/opportunities$/);
  });

  test("runtime detail pages separate optional signup from ungated official links", async ({ page }) => {
    // CI runs without production credentials, so its catalogue may only contain static entries.
    const response = await page.goto("/opportunities/planthealth-erasmus-mundus-2027-2029", {
      waitUntil: "domcontentloaded",
    });
    if (response?.status() === 404 && process.env.REQUIRE_RUNTIME_SCHOLARSHIP !== "1") {
      test.skip(true, "Supabase runtime catalogue not configured for this CI run");
      return;
    }
    expect(response?.status()).toBe(200);
    const article = page.locator("article").first();
    await expect(article.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(article.getByRole("heading", { name: /Who can apply for/ })).toBeVisible();
    await expect(article.getByRole("heading", { name: /How to apply for/ })).toBeVisible();
    await expect(article.getByRole("heading", { name: /Questions about/ })).toBeVisible();
    const actions = article.locator('[data-action-placement="hero"]');
    const signup = actions.getByRole("link", {
      name: /^(Prepare with a free Providia account|Create a free account to save this scholarship)$/,
    });
    await expect(signup).toHaveAttribute("href", "/signup");
    const official = actions.getByRole("link", { name: "View official provider page", exact: true });
    await expect(official).toHaveAttribute("href", /^https:\/\/(?:www\.)?planthealth\.upv\.es\//);
    await expect(official).toHaveAttribute("rel", /(?:^|\s)noopener(?:\s|$)/);
    await expect(actions.getByText(/No Providia account is needed/)).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href", /\/opportunities\/planthealth-erasmus-mundus-2027-2029$/,
    );
  });

  test("the official application is not hidden behind an account or a paid tier", () => {
    const article = readFileSync("src/components/article/RuntimeOpportunityArticle.tsx", "utf8");
    const actions = readFileSync("src/components/article/ScholarshipPageActions.tsx", "utf8");
    expect(article).toContain("ScholarshipPageActions");
    expect(actions).toContain("No Providia account is needed to open the official provider page");
    expect(actions).toContain('track("scholarship_official_click"');
    expect(actions).toContain('track(signedIn ? "scholarship_workspace_intent" : "scholarship_signup_intent"');
    expect(actions).not.toContain("utm_source=");
    expect(actions).toContain("cookieConsent?.analytics === true");
  });
});
