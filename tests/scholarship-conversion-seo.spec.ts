import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { getOpportunities } from "../src/data";
import { opportunityIntentMetadata, scholarshipIntentMetadata } from "../src/lib/seo";
import type { Opportunity } from "../src/data";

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

  test("non-scholarship metadata preserves the actual opportunity type", () => {
    const fellowship = {
      id: "example-research-fellowship",
      slug: "example-research-fellowship",
      title: "Example Research Fellowship",
      shortTitle: "Example Research Fellowship",
      summary: "A research fellowship for early-career applicants.",
      provider: "Example Foundation",
      trust: "verified",
      country: "GB",
      continent: "europe",
      levels: ["postgraduate"],
      fields: ["science"],
      funding: "stipend",
      amountText: "Monthly stipend",
      deadline: "2027-02-01",
      badges: [],
      eligibility: { countries: "any", note: "Open to applicants worldwide." },
      requirements: [],
      officialUrl: "https://example.org/fellowship",
      lastVerified: "2026-12-20",
      scamSignals: [],
      type: "fellowship",
      domain: {
        providerId: "example",
        providerSlug: "example",
        programmeId: "example",
        programmeSlug: "example-research-fellowship",
        cycleId: "cycle-2027",
        cycleKey: "2027",
        kind: "fellowship",
        legacySlug: "example-research-fellowship",
      },
    } as unknown as Opportunity;
    const result = opportunityIntentMetadata(fellowship, "/opportunities/example-research-fellowship");
    expect(String(result.title)).toMatch(/fellowship/i);
    expect(String(result.title)).not.toMatch(/scholarship/i);
    expect(String(result.description)).toMatch(/fellowship/i);
    expect(String(result.description)).not.toMatch(/scholarship/i);
    expect(result.alternates?.canonical).toBe("/opportunities/example-research-fellowship");
  });

  test("the live opportunities index remains crawlable and leads to scholarships and signup", async ({ page }) => {
    const response = await page.goto("/opportunities", { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Find an opportunity worth preparing for" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Browse scholarships" })).toHaveAttribute("href", "/scholarships");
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
    const signup = article.getByRole("link", { name: /Check eligibility & prepare/ }).first();
    await expect(signup).toHaveAttribute("href", /\/signup\?programme=/);
    const official = article.getByRole("link", { name: /View official programme/ }).first();
    await expect(official).toHaveAttribute("href", /^https:\/\//);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href", /\/opportunities\/planthealth-erasmus-mundus-2027-2029$/,
    );
  });

  test("the official application is not hidden behind an account or a paid tier", () => {
    const article = readFileSync("src/components/article/RuntimeOpportunityArticle.tsx", "utf8");
    const actions = readFileSync("src/components/article/ScholarshipPageActions.tsx", "utf8");
    const opportunitiesHub = readFileSync("src/app/(web)/opportunities/page.tsx", "utf8");
    const runtimeArticle = readFileSync("src/components/article/RuntimeOpportunityArticle.tsx", "utf8");
    const saveHook = readFileSync("src/components/article/useSave.ts", "utf8");
    const funnelMigration = readFileSync("supabase/migrations/0143_opportunity_save_funnel_events.sql", "utf8");
    const opportunityRoute = readFileSync("src/app/(web)/opportunities/[programme]/page.tsx", "utf8");
    expect(article).toContain("ScholarshipPageActions");
    expect(actions).toContain("You can open the official programme and application pages without a Providia account.");
    expect(actions).toContain('track("scholarship_official_click"');
    expect(actions).toContain('track("eligibility_check_intent"');
    expect(actions).toContain('track("scholarship_signup_intent"');
    expect(actions).not.toContain("utm_source=organic");
    expect(opportunitiesHub).not.toContain("utm_source=organic");
    expect(runtimeArticle).toContain("Interested in this {kindLabel}?");
    expect(runtimeArticle).not.toContain("Interested in this scholarship?");
    expect(saveHook).toContain("save_opportunity");
    expect(funnelMigration).toContain("save_opportunity");
    expect(opportunitiesHub).toContain('(await getRuntimeOpportunities()).filter((item) => item.trust === "verified")');
    expect(opportunityRoute).toContain('opportunity.trust === "unverified"');
    expect(opportunityRoute).toContain("robots: { index: false, follow: true }");
  });
});
