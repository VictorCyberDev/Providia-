import { expect, test } from "@playwright/test";
import { GET as apiIndex } from "../../src/app/api/public/v1/route";
import { GET as apiList } from "../../src/app/api/public/v1/[collection]/route";
import { GET as apiItem } from "../../src/app/api/public/v1/[collection]/[id]/route";
import { GET as openapi } from "../../src/app/api/public/v1/openapi.json/route";
import { GET as feed } from "../../src/app/feeds/[feed]/route";
import { GET as entitySitemapIndex } from "../../src/app/sitemaps/entities/index.xml/route";
import { GET as entitySitemap } from "../../src/app/sitemaps/entities/[segment]/route";
import { GET as keyFile } from "../../src/app/api/indexnow/key/[key]/route";
import { POST as indexnow } from "../../src/app/api/indexnow/route";

/** Calls the real route handlers (default flags: every built entity type) against the shipped catalogue. */
const req = (path: string, headers: Record<string, string> = {}) => new Request(`http://localhost:3000${path}`, { headers });
const p = <T,>(v: T) => ({ params: Promise.resolve(v) });

test.describe("discovery route handlers", () => {
  test("API index, a list and an item respond with JSON, canonical URLs and cache/CORS headers", async () => {
    const index = await apiIndex(req("/api/public/v1", { "x-real-ip": "198.51.100.1" }));
    expect(index.status).toBe(200);
    expect(index.headers.get("access-control-allow-origin")).toBe("*");
    expect(index.headers.get("x-ratelimit-limit")).toBeTruthy();

    const list = await apiList(req("/api/public/v1/programmes?page_size=2", { "x-real-ip": "198.51.100.1" }), p({ collection: "programmes" }));
    const body = (await list.json()) as { data: Array<{ id: string; url: string; updated_at: string | null; provenance: { sources: unknown[] } }>; meta: { total_items: number } };
    expect(list.status).toBe(200);
    expect(body.data.length).toBeLessThanOrEqual(2);
    expect(body.meta.total_items).toBeGreaterThanOrEqual(body.data.length);
    for (const d of body.data) {
      expect(d.url).toMatch(/\/opportunities\/[a-z0-9-]+$/);
      if (d.updated_at) expect(d.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}/);
      expect(d.provenance.sources.length).toBeGreaterThan(0);
    }
    if (body.data[0]) {
      const slug = body.data[0].id.replace("programme:", "");
      const item = await apiItem(req(`/api/public/v1/programmes/${slug}`, { "x-real-ip": "198.51.100.1" }), p({ collection: "programmes", id: slug }));
      expect(item.status).toBe(200);
      expect(((await item.json()) as { data: { id: string } }).data.id).toBe(body.data[0].id);
    }

    // an unknown collection answers a problem+json 404
    const notLive = await apiList(req("/api/public/v1/not-a-collection", { "x-real-ip": "198.51.100.1" }), p({ collection: "not-a-collection" }));
    expect(notLive.status).toBe(404);
    expect(notLive.headers.get("content-type")).toContain("application/problem+json");
    const courses = await apiList(req("/api/public/v1/courses", { "x-real-ip": "198.51.100.1" }), p({ collection: "courses" }));
    expect(courses.status).toBe(200);
  });

  test("the API rate-limits a single client", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 125; i++) statuses.push((await apiIndex(req("/api/public/v1", { "x-real-ip": "203.0.113.77" }))).status);
    expect(statuses.slice(0, 120).every((s) => s === 200)).toBe(true);
    expect(statuses[124]).toBe(429);
    const blocked = await apiIndex(req("/api/public/v1", { "x-real-ip": "203.0.113.77" }));
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  test("OpenAPI route serves a valid OpenAPI 3 document", async () => {
    const doc = (await (await openapi()).json()) as { openapi: string; paths: Record<string, unknown> };
    expect(doc.openapi).toMatch(/^3\./);
    expect(Object.keys(doc.paths)).toContain("/api/public/v1/programmes/{id}");
  });

  test("feeds: closing-soon in JSON and Atom, and non-live or unknown feeds 404", async () => {
    const json = await feed(req("/feeds/closing-soon.json"), p({ feed: "closing-soon.json" }));
    expect(json.status).toBe(200);
    expect(json.headers.get("content-type")).toContain("application/feed+json");
    expect(((await json.json()) as { version: string }).version).toBe("https://jsonfeed.org/version/1.1");
    const atom = await feed(req("/feeds/new-opportunities.atom"), p({ feed: "new-opportunities.atom" }));
    expect(atom.status).toBe(200);
    expect(await atom.text()).toContain("<feed xmlns=\"http://www.w3.org/2005/Atom\">");
    for (const f of ["nope.json", "closing-soon.xml", "../x.json", "providers.json"]) expect((await feed(req(`/feeds/${f}`), p({ feed: f }))).status, f).toBe(404);
  });

  test("entity sitemap index and chunks: only live types, unknown segments 404", async () => {
    const xml = await (await entitySitemapIndex()).text();
    expect(xml).toContain("<sitemapindex");
    expect(xml).toContain("/sitemaps/entities/course-1.xml");
    const { getPublicIndex } = await import("../../src/lib/discovery/public-index");
    const index = await getPublicIndex();
    expect(xml.includes("provider-1.xml")).toBe(index.byType("provider").some((provider) => provider.hasOwnPage && provider.indexable));
    const chunk = await entitySitemap(req("/x"), p({ segment: "course-1.xml" }));
    expect(chunk.status).toBe(200);
    const body = await chunk.text();
    expect(body).toContain("<urlset");
    expect(body.match(/<loc>/g)!.length).toBeGreaterThan(0);
    expect((await entitySitemap(req("/x"), p({ segment: "unknown-type-1.xml" }))).status).toBe(404);
    expect((await entitySitemap(req("/x"), p({ segment: "../../etc/passwd" }))).status).toBe(404);
  });

  test("IndexNow: key file only serves the configured key; trigger needs the cron secret", async () => {
    const prevKey = process.env.INDEXNOW_KEY;
    const prevSecret = process.env.CRON_SECRET;
    try {
      delete process.env.INDEXNOW_KEY;
      expect((await keyFile(req("/k"), p({ key: "abcdef0123456789" }))).status).toBe(404);
      process.env.INDEXNOW_KEY = "abcdef0123456789abcdef";
      expect(await (await keyFile(req("/k"), p({ key: "abcdef0123456789abcdef" }))).text()).toBe("abcdef0123456789abcdef");
      expect((await keyFile(req("/k"), p({ key: "wrongwrongwrong" }))).status).toBe(404);
      process.env.CRON_SECRET = "s3cret";
      expect((await indexnow(req("/api/indexnow"))).status).toBe(404);
      expect((await indexnow(new Request("http://localhost:3000/api/indexnow", { method: "POST", headers: { authorization: "Bearer wrong" } }))).status).toBe(404);
    } finally {
      if (prevKey === undefined) delete process.env.INDEXNOW_KEY; else process.env.INDEXNOW_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prevSecret;
    }
  });
});
