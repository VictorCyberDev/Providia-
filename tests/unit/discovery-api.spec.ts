import { expect, test } from "@playwright/test";
import { API_PREFIX, MAX_PAGE_SIZE, RATE_LIMIT, checkRateLimit, clientKey, handleApiRequest, parseListQuery, rateLimitHeaders, serializeEntity, tooManyRequests, type RateLimitState } from "../../src/lib/discovery/api";
import { buildEntityIndex, liveSwitch } from "../../src/lib/discovery/entities";
import { everyTypeLive } from "../../src/lib/discovery/flags";
import { contentHash, memoryStore, planSubmission, submitIndexNow, validIndexNowKey, keyLocation, INDEXNOW_ENDPOINT } from "../../src/lib/discovery/indexnow";
import { opp, testSource } from "../../src/lib/discovery/testing";

const SITE = "https://providia.test";
const all = everyTypeLive;
const legacyOnly = liveSwitch("programme,opportunity,change,guide");
const idx = () => buildEntityIndex(testSource(), { isLive: all, siteUrl: SITE });
const headers = (h: Record<string, string> = {}) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });
const call = (path: string, h: Record<string, string> = {}, isLive = all, index = idx()) => {
  const [pathname, query] = path.split("?");
  const segments = pathname.replace(API_PREFIX, "").split("/").filter(Boolean);
  return handleApiRequest({ url: `${SITE}${pathname}${query ? `?${query}` : ""}`, headers: headers(h) }, segments, index, isLive);
};
type Page = { data: Array<{ id: string }>; meta: { page: number; page_size: number; total_items: number; total_pages: number }; links: Record<string, string | null> };

test.describe("public read API v1", () => {
  test("index lists live collections with counts and the OpenAPI link", () => {
    const r = call(API_PREFIX);
    const body = r.body as { version: string; openapi: string; collections: Array<{ name: string; count: number }> };
    expect(r.status).toBe(200);
    expect(body.version).toBe("v1");
    expect(body.openapi).toBe(`${SITE}/api/public/v1/openapi.json`);
    expect(body.collections.find((c) => c.name === "courses")!.count).toBe(2);
    const limited = call(API_PREFIX, {}, legacyOnly).body as typeof body;
    expect(limited.collections.map((c) => c.name).sort()).toEqual(["changes", "guides", "opportunities", "programmes"]);
  });

  test("lists are paginated, stable, id-ordered and link to each other", () => {
    const first = call(`${API_PREFIX}/skills?page_size=1`).body as Page;
    expect(first.meta).toEqual({ page: 1, page_size: 1, total_items: 2, total_pages: 2 });
    expect(first.data.map((d) => d.id)).toEqual(["skill:ai.embeddings"]);
    expect(first.links.prev).toBeNull();
    expect(first.links.next).toBe(`${SITE}/api/public/v1/skills?page=2&page_size=1`);
    const second = call(`${API_PREFIX}/skills?page=2&page_size=1`).body as Page;
    expect(second.data.map((d) => d.id)).toEqual(["skill:ai.rag-pipelines"]);
    expect(second.links.next).toBeNull();
    const beyond = call(`${API_PREFIX}/skills?page=9&page_size=1`).body as Page;
    expect(beyond.data).toEqual([]);
    expect(beyond.meta.total_items).toBe(2);
  });

  test("careers is also reachable as roles", () => {
    expect((call(`${API_PREFIX}/roles`).body as Page).data.map((d) => d.id)).toEqual(["career:ai-engineer"]);
  });

  test("a record carries stable id, canonical url, timestamp, provenance and relationships; dotted skill ids work", () => {
    const r = call(`${API_PREFIX}/skills/ai.rag-pipelines`);
    expect(r.status).toBe(200);
    const d = (r.body as { data: ReturnType<typeof serializeEntity> }).data;
    expect(d).toMatchObject({ id: "skill:ai.rag-pipelines", url: `${SITE}/skills/ai.rag-pipelines`, updated_at: "2026-09-01", has_own_page: true });
    expect(d.provenance.statement).toContain("authored framework");
    expect(d.relationships.find((x) => x.rel === "competency")!.target).toMatchObject({ id: "competency:ai.retrieval", api_url: `${SITE}/api/public/v1/competencies/ai.retrieval` });
    expect(d.api_url).toBe(`${SITE}/api/public/v1/skills/ai.rag-pipelines`);
  });

  test("opportunity records carry provenance references and no private or evidence text", () => {
    const d = (call(`${API_PREFIX}/opportunities/beta-2026`).body as { data: ReturnType<typeof serializeEntity> }).data;
    expect(d.url).toBe(`${SITE}/opportunities/beta-2026`);
    expect(d.provenance.sources[0]).toMatchObject({ url: "https://example.org/beta-2026", role: "official", checked_at: "2026-10-19" });
    expect(d.provenance.verification!.find((v) => v.field === "deadline")).toMatchObject({ status: "changed", checked_at: "2026-10-19" });
    const text = JSON.stringify(d);
    expect(text).not.toContain("The deadline moved.");
    for (const forbidden of ["email", "user_id", "password", "token", "sponsored"]) expect(text.toLowerCase()).not.toContain(forbidden);
  });

  test("scam-warning listings are not retrievable by id or in lists", () => {
    expect(call(`${API_PREFIX}/opportunities/scam-1`).status).toBe(404);
    expect((call(`${API_PREFIX}/opportunities`).body as Page).data.some((d) => d.id.includes("scam"))).toBe(false);
  });

  test("updated_since filters by the recorded date and drops unknown dates", () => {
    expect((call(`${API_PREFIX}/learning-paths`).body as Page).data).toHaveLength(1);
    expect((call(`${API_PREFIX}/learning-paths?updated_since=2000-01-01`).body as Page).data).toHaveLength(1);
    expect((call(`${API_PREFIX}/learning-paths?updated_since=2027-01-01`).body as Page).data).toHaveLength(0);
    expect((call(`${API_PREFIX}/courses?updated_since=2026-09-22`).body as Page).data.map((d) => d.id)).toEqual(["course:rag-advanced"]);
  });

  test("invalid parameters and identifiers are rejected with problem+json, never crash", () => {
    for (const q of ["page=0", "page=abc", "page=-1", "page_size=0", `page_size=${MAX_PAGE_SIZE + 1}`, "updated_since=yesterday", "updated_since=2026-13-45"]) {
      const r = call(`${API_PREFIX}/courses?${q}`);
      expect(r.status, q).toBe(400);
      expect(r.headers["content-type"]).toContain("application/problem+json");
    }
    expect(call(`${API_PREFIX}/courses/..%2Fsecret`).status).toBe(400);
    expect(call(`${API_PREFIX}/courses/%E0%A4%A`).status).toBe(400);
    expect(call(`${API_PREFIX}/courses/${"a".repeat(500)}`).status).toBe(400);
    expect(call(`${API_PREFIX}/courses/nope`).status).toBe(404);
    expect(call(`${API_PREFIX}/users`).status).toBe(404);
    expect(call(`${API_PREFIX}/courses/a/b`).status).toBe(404);
  });

  test("collections that are not live answer 404 rather than pointing at pages that do not exist", () => {
    const live = legacyOnly;
    const index = buildEntityIndex(testSource(), { isLive: live, siteUrl: SITE });
    expect(call(`${API_PREFIX}/courses`, {}, live, index).status).toBe(404);
    expect(call(`${API_PREFIX}/skills/ai.rag-pipelines`, {}, live, index).status).toBe(404);
    expect(call(`${API_PREFIX}/programmes`, {}, live, index).status).toBe(200);
  });

  test("responses are cacheable, CORS-open, GET-only data, and honour If-None-Match", () => {
    const r = call(`${API_PREFIX}/guides`);
    expect(r.headers["access-control-allow-origin"]).toBe("*");
    expect(r.headers["cache-control"]).toContain("s-maxage");
    const again = call(`${API_PREFIX}/guides`, { "if-none-match": r.headers.etag });
    expect(again.status).toBe(304);
    expect(call(`${API_PREFIX}/guides`, { "if-none-match": 'W/"other"' }).status).toBe(200);
  });
});

test.describe("rate limiting", () => {
  test("allows the limit, then blocks until the window resets, per client", () => {
    const store = new Map<string, RateLimitState>();
    const cfg = { limit: 3, windowMs: 1000, maxClients: 10 };
    const results = [0, 1, 2, 3, 4].map(() => checkRateLimit("1.1.1.1", 1000, cfg, store));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false, false]);
    expect(results[2].remaining).toBe(0);
    expect(checkRateLimit("2.2.2.2", 1000, cfg, store).allowed).toBe(true);
    expect(checkRateLimit("1.1.1.1", 2001, cfg, store).allowed).toBe(true);
  });

  test("memory is bounded under many distinct clients", () => {
    const store = new Map<string, RateLimitState>();
    const cfg = { limit: 5, windowMs: 60_000, maxClients: 50 };
    for (let i = 0; i < 500; i++) checkRateLimit(`10.0.${i >> 8}.${i & 255}`, 1000, cfg, store);
    expect(store.size).toBeLessThanOrEqual(50);
  });

  test("429 carries Retry-After and rate-limit headers; client key ignores junk headers", () => {
    const blocked = tooManyRequests({ limit: 3, remaining: 0, resetAt: 5000 }, 1000);
    expect(blocked.status).toBe(429);
    expect(blocked.headers["retry-after"]).toBe("4");
    expect(rateLimitHeaders({ limit: RATE_LIMIT.limit, remaining: 7, resetAt: 5000 })["x-ratelimit-remaining"]).toBe("7");
    expect(clientKey(headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientKey(headers({ "x-real-ip": "<script>" }))).toBe("unknown");
    expect(clientKey(headers())).toBe("unknown");
  });

  test("query parser defaults", () => {
    expect(parseListQuery(new URLSearchParams(""))).toEqual({ ok: true, page: 1, pageSize: 25, updatedSince: null });
  });
});

test.describe("IndexNow", () => {
  const index = () => buildEntityIndex(testSource(), { isLive: liveSwitch("programme,course,guide"), siteUrl: SITE });
  const KEY = "abcdef0123456789abcdef0123456789";
  const okFetch = () => {
    const calls: Array<{ url: string; body: { host: string; key: string; keyLocation: string; urlList: string[] } }> = [];
    const fetchImpl = (async (url: string, init: { body: string }) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response("", { status: 200 }); }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  };

  test("key validation follows the protocol and the key file lives at the site root", () => {
    expect(validIndexNowKey(KEY)).toBe(true);
    for (const bad of ["short", "has space 12345678", "../../etc/passwd1", "x".repeat(129), "", undefined]) expect(validIndexNowKey(bad as string)).toBe(false);
    expect(keyLocation(SITE, KEY)).toBe(`${SITE}/${KEY}.txt`);
  });

  test("submits only eligible URLs once; an unchanged rerun submits nothing", async () => {
    const store = memoryStore();
    const { calls, fetchImpl } = okFetch();
    const run = () => submitIndexNow({ index: index(), isLive: liveSwitch("programme,course,guide"), store, key: KEY, fetchImpl, now: () => new Date("2026-10-20T00:00:00Z") });
    const first = await run();
    expect(first).toMatchObject({ status: "submitted", submitted: 5, batches: 1 });
    expect(calls[0].url).toBe(INDEXNOW_ENDPOINT);
    expect(calls[0].body).toMatchObject({ host: "providia.test", key: KEY, keyLocation: `${SITE}/${KEY}.txt` });
    expect(calls[0].body.urlList).toEqual(expect.arrayContaining([`${SITE}/learn/rag-basics`, `${SITE}/opportunities/alpha`, `${SITE}/guides/how-to-apply`]));
    expect(calls[0].body.urlList.every((u) => u.startsWith(SITE))).toBe(true);
    expect(calls[0].body.urlList.some((u) => u.includes("/careers/") || u.includes("alpha-2025"))).toBe(false);
    const second = await run();
    expect(second.status).toBe("nothing_to_submit");
    expect(calls).toHaveLength(1);
  });

  test("only a meaningful change is resubmitted", async () => {
    const store = memoryStore();
    const { calls, fetchImpl } = okFetch();
    const live = liveSwitch("programme,course,guide");
    await submitIndexNow({ index: index(), isLive: live, store, key: KEY, fetchImpl });
    const changed = testSource();
    changed.opportunities = changed.opportunities.map((o) => (o.id === "beta-2026" ? opp({ ...o, deadline: "2027-01-10" }) : o));
    const r = await submitIndexNow({ index: buildEntityIndex(changed, { isLive: live, siteUrl: SITE }), isLive: live, store, key: KEY, fetchImpl });
    expect(r.submitted).toBe(1);
    expect(calls[1].body.urlList).toEqual([`${SITE}/opportunities/beta-2026`]);
  });

  test("a failed submission records nothing, so the next run retries it", async () => {
    const store = memoryStore();
    const live = liveSwitch("programme,course,guide");
    const failing = (async () => new Response("", { status: 429 })) as unknown as typeof fetch;
    const r = await submitIndexNow({ index: index(), isLive: live, store, key: KEY, fetchImpl: failing });
    expect(r.status).toBe("failed");
    expect(store.rows.size).toBe(0);
    const thrown = (async () => { throw new Error("network"); }) as unknown as typeof fetch;
    expect((await submitIndexNow({ index: index(), isLive: live, store, key: KEY, fetchImpl: thrown })).status).toBe("failed");
    const { fetchImpl } = okFetch();
    expect((await submitIndexNow({ index: index(), isLive: live, store, key: KEY, fetchImpl })).status).toBe("submitted");
  });

  test("not configured without a valid key or on a non-public host; never fetches", async () => {
    const { calls, fetchImpl } = okFetch();
    const live = liveSwitch("programme");
    expect((await submitIndexNow({ index: index(), isLive: live, store: memoryStore(), key: undefined, fetchImpl })).status).toBe("not_configured");
    const local = buildEntityIndex(testSource(), { isLive: live, siteUrl: "http://localhost:3000" });
    expect((await submitIndexNow({ index: local, isLive: live, store: memoryStore(), key: KEY, fetchImpl })).status).toBe("not_configured");
    expect(calls).toHaveLength(0);
  });

  test("content hash ignores ordering but changes with text, dates and relationships", () => {
    const i = index();
    const e = i.byId.get("programme:alpha")!;
    expect(contentHash(e)).toBe(contentHash({ ...e, relationships: [...e.relationships].reverse() }));
    expect(contentHash(e)).not.toBe(contentHash({ ...e, title: "Other" }));
    expect(contentHash(e)).not.toBe(contentHash({ ...e, updatedAt: "2026-10-19" }));
    expect(planSubmission(i, liveSwitch("programme"), new Map()).every((p) => /^[0-9a-f]{32}$/.test(p.hash))).toBe(true);
  });
});
