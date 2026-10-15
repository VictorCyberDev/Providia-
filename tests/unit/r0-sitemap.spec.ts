import { expect, test } from "@playwright/test";
import robots from "../../src/app/robots";
import sitemap from "../../src/app/sitemap";
import { buildSitemapSegments } from "../../src/lib/search/sitemaps";

const TODAY = "2026-10-15";

test.describe("R0 sitemap architecture", () => {
  test("the flat sitemap lists every URL exactly once", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.length).toBeGreaterThan(0);
    expect(new Set(urls).size).toBe(urls.length);
  });

  test("the segment routes are the same URLs as the flat sitemap, so they cannot diverge", () => {
    const flat = sitemap().map((entry) => entry.url).sort();
    const union = buildSitemapSegments().flatMap((segment) => segment.entries.map((entry) => entry.url)).sort();
    expect(union).toEqual(flat);
    // No URL sits in two segments.
    expect(new Set(union).size).toBe(union.length);
    expect(buildSitemapSegments(TODAY).length).toBeGreaterThanOrEqual(3);
  });

  test("robots.txt names only /sitemap.xml", () => {
    const { sitemap: listed } = robots();
    const names = ([] as string[]).concat(listed ?? []);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/\/sitemap\.xml$/);
  });
});
