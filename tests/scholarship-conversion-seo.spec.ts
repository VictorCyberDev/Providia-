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

  test("runtime detail pages provide ungated official links and tracked signup intent", async ({ page }) => {
    // CI runs without production credentials, so its catalogue may only contain static entries.
    const response = await page.goto("/opportunities/planthealth-erasmus-mundus-2027-2029", {
      waitUntil: "domcontentloaded",
    });
    if (response?.status() === 404) {
      test.skip(true, "Supabase runtime catalogue not configured for this CI run");
      return;
    }
    expect(response?.status()).toBe(200);
    const article = page.locator("article").first();
    await expect(article.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(article.getByRole("heading", { name: /Who can apply for/ })).toBeVisible();
    await expect(article.getByRole("heading", { name: /How to apply for/ })).toBeVisible();
    await expect(article.getByRole("heading", { name: /Questions about/ })).toBeVisible();
    const signup = article.getByRole("link", { name: /Prepare with a free Providia account/ }).first();
    await expect(signup).toHaveAttribute("href", /\/signup\?programme=/);
    const official = article.getByRole("link", { name: /View official provider page/ }).first();
    await expect(official).toHaveAttribute("href", /^https:\/\//);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href", /\/opportunities\/planthealth-erasmus-mundus-2027-2029$/,
    );
  });

  test("the official application is not hidden behind an account or a paid tier", () => {
    const article = readFileSync("src/components/article/RuntimeOpportunityArticle.tsx", "utf8");
    const actions = readFileSync("src/components/article/ScholarshipPageActions.tsx", "utf8");
    expect(article).toContain("ScholarshipPageActions");
    expect(actions).toContain("You can open the official programme and application pages without a Providia account.");
    expect(actions).toContain('track("scholarship_official_click"');
    expect(actions).toContain('track("eligibility_check_intent"');
    expect(actions).toContain('track("scholarship_signup_intent"');
    expect(actions).not.toContain("utm_source=organic");
  });
});
