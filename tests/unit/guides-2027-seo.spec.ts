import { expect, test } from "@playwright/test";
import { GUIDES, guideBySlug } from "../../src/content/guides";
import { GUIDES_2027 } from "../../src/content/guides-2027";
import { guideMetadata } from "../../src/lib/seo";
import { buildSitemapSegments } from "../../src/lib/search/sitemaps";
import { topicBySlug } from "../../src/components/web/topics";
import { getOpportunities } from "../../src/data";
import { daysLeft } from "../../src/components/opportunity/DeadlineChip";

const expected = [
  "commonwealth-shared-scholarship-2027",
  "erasmus-mundus-scholarships-2027",
  "scholarships-without-ielts-2027",
  "stipendium-hungaricum-2027-2028",
  "mastercard-foundation-scholarships-2027",
  "full-ride-usa-scholarships-2027",
  "fully-funded-scholarships-african-students-2027",
  "scholarships-with-low-gpa-2027",
  "eth-zurich-esop-scholarship-2027"
];

test.describe("2027 research-led SEO campaign", () => {
  test("all nine original guide routes have distinct canonicals and appear in sitemap", () => {
    expect(GUIDES_2027.map((g) => g.slug)).toEqual(expected);
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    const paths = new Set(buildSitemapSegments("2026-11-19").flatMap((s) => s.entries.map((x) => new URL(x.url).pathname)));
    for (const slug of expected) {
      expect(guideBySlug(slug)?.slug).toBe(slug);
      expect(guideMetadata(guideBySlug(slug)!).alternates?.canonical).toBe(`/guides/${slug}`);
      expect(paths.has(`/guides/${slug}`), slug).toBe(true);
    }
    const closingSoon = topicBySlug("closing-soon");
    expect(closingSoon).toBeTruthy();
    const closingSoonInventory = getOpportunities().filter((opportunity) => opportunity.trust === "verified" && (!opportunity.deadline || daysLeft(opportunity.deadline) >= 0) && closingSoon!.filter(opportunity)).length;
    expect(paths.has("/scholarships/for/closing-soon")).toBe(closingSoonInventory >= 3);
  });

  test("every guide has useful original material, source links, a CTA, and no mismatched table cells", () => {
    for (const guide of GUIDES_2027) {
      expect(guide.title.length, guide.slug).toBeGreaterThan(30);
      expect(guide.sections.length, guide.slug).toBeGreaterThanOrEqual(4);
      expect(guide.faqs.length, guide.slug).toBeGreaterThanOrEqual(3);
      expect(guide.sources?.length ?? 0, guide.slug).toBeGreaterThanOrEqual(2);
      expect(guide.primaryAction?.length ?? 0, guide.slug).toBeGreaterThan(15);
      expect(guide.updated, guide.slug).toBe("2026-11-19");
      const words = guide.sections.flatMap((s) => [...(s.paras || []), ...(s.list || []), ...(s.steps || [])]).join(" ").split(/\s+/).length;
      expect(words, guide.slug).toBeGreaterThan(350);
      for (const source of guide.sources || []) {
        expect(source.url, guide.slug).toMatch(/^https:\/\/[^\s/]+\//);
        expect(source.label.trim().length, guide.slug).toBeGreaterThan(8);
      }
      for (const section of guide.sections) if (section.table) {
        expect(section.table.headers.length, section.heading).toBeGreaterThanOrEqual(2);
        for (const cells of section.table.rows) {
          expect(cells.length, section.heading).toBe(section.table.headers.length);
        }
      }
    }
  });

  test("time-sensitive facts are not turned into misleading universal deadlines", () => {
    const hungary = guideBySlug("stipendium-hungaricum-2027-2028")!;
    expect(hungary.status).toBe("preparing");
    expect(hungary.statusText).toMatch(/not yet published/i);
    const eth = guideBySlug("eth-zurich-esop-scholarship-2027")!;
    expect(JSON.stringify(eth)).toMatch(/11:59 a\.m\. CET/);
    expect(JSON.stringify(eth)).not.toMatch(/30 November 2026[^"]*23:59/);
    const mastercard = guideBySlug("mastercard-foundation-scholarships-2027")!;
    expect(JSON.stringify(mastercard)).toMatch(/fee-waiver request/i);
    expect(JSON.stringify(mastercard)).toMatch(/course.{0,30}funding deadline/i);
    expect(GUIDES_2027.every((g) => g.featuredOpportunitySlugs !== undefined)).toBe(true);
  });
});
