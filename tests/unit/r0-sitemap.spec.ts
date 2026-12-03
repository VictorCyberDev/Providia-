import { expect, test } from "@playwright/test";
import robots from "../../src/app/robots";
import { GET as sitemapIndex } from "../../src/app/sitemap.xml/route";
import { GET as legacySegment } from "../../src/app/sitemaps/[segment]/route";
import { GET as entitySegment } from "../../src/app/sitemaps/entities/[segment]/route";
import { currentSitemapFiles } from "../../src/lib/discovery/sitemap-set";
import { SITEMAP_CHUNK } from "../../src/lib/discovery/sitemaps";
import { buildSitemapSegments, programmeSitemapLastmod } from "../../src/lib/search/sitemaps";

const p = <T,>(v: T) => ({ params: Promise.resolve(v) });
const req = (path: string) => new Request(`http://localhost:3000${path}`);
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));

/** R0 sitemap architecture, as restated by M11/M26: /sitemap.xml is a sitemap INDEX over core, discovery, programme and entity files. */
test.describe("R0 sitemap architecture (sitemap index)", () => {
  test("/sitemap.xml is a sitemap index whose files are all reachable and every URL appears exactly once across them", async () => {
    const res = await sitemapIndex();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const xml = await res.text();
    expect(xml).toContain("<sitemapindex");
    expect(xml).not.toContain("<urlset");
    const fileUrls = locs(xml);
    expect(fileUrls.length).toBeGreaterThanOrEqual(3);
    expect(new Set(fileUrls).size).toBe(fileUrls.length);

    const all: string[] = [];
    for (const fileUrl of fileUrls) {
      const path = new URL(fileUrl).pathname;
      const isEntity = path.startsWith("/sitemaps/entities/");
      const name = path.split("/").pop()!;
      const response = isEntity ? await entitySegment(req(path), p({ segment: name })) : await legacySegment(req(path), p({ segment: name }));
      expect(response.status, path).toBe(200);
      const urls = locs(await response.text());
      expect(urls.length, path).toBeGreaterThan(0);
      expect(urls.length, `${path} stays under the per-file cap`).toBeLessThanOrEqual(SITEMAP_CHUNK);
      all.push(...urls);
    }
    expect(all.length).toBeGreaterThan(0);
    expect(new Set(all).size, "no URL is listed in two files").toBe(all.length);
  });

  test("the legacy M5 segments are all in the index and their URLs are all in the files (nothing silently dropped)", async () => {
    const files = await currentSitemapFiles();
    const listed = new Set(files.flatMap((f) => f.urls.map((u) => u.loc)));
    const legacy = buildSitemapSegments().flatMap((s) => s.entries.map((e) => e.url));
    expect(legacy.length).toBeGreaterThan(0);
    for (const url of legacy) expect(listed.has(url), url).toBe(true);
    expect(buildSitemapSegments().length).toBeGreaterThanOrEqual(3);
    for (const name of buildSitemapSegments().map((s) => s.name)) expect(files.some((f) => f.name === name && f.group !== "entity")).toBe(true);
  });

  test("unknown sitemap names are 404 and the two namespaces do not leak into each other", async () => {
    expect((await legacySegment(req("/sitemaps/nope.xml"), p({ segment: "nope.xml" }))).status).toBe(404);
    expect((await legacySegment(req("/sitemaps/entities"), p({ segment: "entities" }))).status).toBe(404);
    expect((await entitySegment(req("/x"), p({ segment: "core.xml" }))).status).toBe(404);
    expect((await entitySegment(req("/x"), p({ segment: "../../etc/passwd" }))).status).toBe(404);
  });

  test("robots.txt names only the sitemap index", () => {
    const { sitemap: listed } = robots();
    const names = ([] as string[]).concat(listed ?? []);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/\/sitemap\.xml$/);
  });
});

test("programme sitemap dates use material editorial changes without changing verification", () => {
  const today = "2026-12-03";
  const facts = { lastVerified: "2026-09-27", editorialContentUpdatedAt: today };
  expect(programmeSitemapLastmod(facts, today)).toBe(today);
  expect(facts.lastVerified).toBe("2026-09-27");
  expect(programmeSitemapLastmod({lastVerified: today, editorialContentUpdatedAt: "2026-11-21"}, today)).toBe(today);
  for (const date of ["2026-12-04", "2026-11-31", "2026-00-03", "2026-11-22T00:00:00Z", ""]) {
    expect(programmeSitemapLastmod({...facts, editorialContentUpdatedAt: date}, today)).toBe("2026-09-27");
  }
  expect(programmeSitemapLastmod({lastVerified: "not a date"}, today)).toBeUndefined();
});
