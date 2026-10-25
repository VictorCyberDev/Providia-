import { expect, test } from "@playwright/test";
import {
  cannotFind, contentNeedingUpdate, conversionDrops, demandReport, emergingMarkets, recurringQuestions, topQuestions, utilityToCreate,
  type GrowthSignal,
} from "../../src/domain/growth/intelligence";
import { ADAPTERS, runExternalAdapters, sitemapAdapter, type Fetcher } from "../../src/lib/growth/external";

let n = 0;
const sig = (kind: string, day: string, dims: Record<string, unknown>, value: number, extra: Partial<GrowthSignal> = {}): GrowthSignal => ({
  id: `s${++n}`, kind, occurredOn: day, dims, value, distinctUsers: Math.max(5, value), ...extra,
});

test.describe("growth G1: demand intelligence", () => {
  const signals: GrowthSignal[] = [
    sig("search_volume", "2026-03-01", { term: "chevening deadline" }, 12),
    sig("search_volume", "2026-03-02", { term: "Deadline for Chevening" }, 9),
    sig("search_volume", "2026-03-03", { term: "chevening deadlines" }, 7),
    sig("search_volume", "2026-03-03", { term: "daad stipend amount" }, 20),
    sig("search_zero_result", "2026-03-03", { term: "daad stipend amount" }, 18),
    sig("search_zero_result", "2026-03-03", { term: "chevening deadline" }, 5),
    sig("search_volume", "2026-03-03", { term: "ielts tips" }, 30),
  ];

  test("what users ask for merges variants and ranks by searchers", () => {
    const top = topQuestions(signals);
    expect(top[0]).toMatchObject({ key: "ielts tip", score: 30 });
    const chev = top.find((t) => t.key === "chevening deadline")!;
    expect(chev.score).toBe(28);
    expect(chev.signalIds).toHaveLength(3);
  });

  test("what they cannot find: zero-result terms by share, citing signals", () => {
    const r = cannotFind(signals);
    expect(r.status).toBe("ok");
    expect(r.items.map((i) => i.key)).toEqual(["amount daad stipend"]); // chevening zero-share 5/28 < 30%
    expect(r.items[0]!.zeroResultShare).toBe(0.9);
    expect(r.items[0]!.signalIds.length).toBeGreaterThan(0);
  });

  test("no search signals at all is insufficient_data, not an empty 'nothing is missing'", () => {
    expect(cannotFind([]).status).toBe("insufficient_data");
    expect(cannotFind(signals.filter((s) => s.kind === "search_volume")).status).toBe("ok");
  });

  test("signals under k are ignored even if handed in", () => {
    const tiny = [sig("search_volume", "2026-03-01", { term: "secret thing" }, 3, { distinctUsers: 3 })];
    expect(topQuestions(tiny)).toEqual([]);
    expect(recurringQuestions([...tiny, ...tiny, ...tiny])).toEqual([]);
  });

  test("conversion drops: rates between steps; a missing step is unknown (null), never 0", () => {
    const ev = [
      sig("event_count", "2026-03-03", { name: "search" }, 200),
      sig("event_count", "2026-03-03", { name: "save_scholarship" }, 50),
      sig("event_count", "2026-03-03", { name: "start_application" }, 5),
      sig("event_count", "2026-03-03", { name: "upgrade_click" }, 40),
    ];
    const d = conversionDrops(ev);
    expect(d.discovery_to_application!.map((s) => s.rate)).toEqual([0.25, 0.1]);
    expect(d.upgrade![0]).toMatchObject({ from: "upgrade_click", to: "checkout_start", rate: null, toCount: null });
    expect(d.upgrade![0]!.signalIds).toHaveLength(1);
  });

  test("emerging markets: growth versus the prior window, new markets flagged with null growth, small ones excluded", () => {
    const m = [
      sig("search_volume", "2026-03-20", { term: "x" }, 30, { country: "ke" }),
      sig("search_volume", "2026-03-05", { term: "x" }, 10, { country: "ke" }),
      sig("search_volume", "2026-03-20", { term: "x" }, 12, { country: "ng" }),
      sig("search_volume", "2026-03-05", { term: "x" }, 12, { country: "ng" }),
      sig("search_volume", "2026-03-19", { term: "x" }, 15, { country: "rw" }),
      sig("search_volume", "2026-03-19", { term: "x" }, 5, { country: "tz" }),
    ];
    const e = emergingMarkets(m, "2026-03-21", 14, 10, 1.5);
    expect(e.map((x) => `${x.dimension}:${x.market}:${x.growth}`)).toEqual(["country:ke:3", "country:rw:null"]);
  });

  test("recurring questions need several distinct days", () => {
    const r = recurringQuestions(signals, 3);
    expect(r.map((x) => x.key)).toEqual(["chevening deadline"]);
    expect(r[0]!.days).toBe(3);
  });

  test("content needing update: provider change after last update, or stale with traffic", () => {
    const s = [
      sig("page_views", "2026-03-01", { path: "/guides/chevening" }, 50),
      sig("provider_change", "2026-02-15", { path: "/guides/chevening" }, 1, { distinctUsers: null }),
      sig("page_views", "2026-03-01", { path: "/guides/daad" }, 80),
      sig("page_views", "2026-03-01", { path: "/guides/fresh" }, 90),
    ];
    const u = contentNeedingUpdate(
      s,
      [
        { slug: "chevening", path: "/guides/chevening", updatedOn: "2026-01-01" },
        { slug: "daad", path: "/guides/daad", updatedOn: "2025-01-01" },
        { slug: "fresh", path: "/guides/fresh", updatedOn: "2026-02-20" },
      ],
      "2026-03-10",
    );
    expect(u.map((x) => `${x.path}:${x.reason}`)).toEqual(["/guides/daad:stale_with_traffic", "/guides/chevening:provider_changed_after_update"]);
    expect(u.every((x) => x.signalIds.length > 0)).toBe(true);
  });

  test("utility to create: unmet or recurring demand that no existing asset covers", () => {
    const out = utilityToCreate(signals, [{ slug: "chevening-deadline", path: "/g/chevening-deadline", updatedOn: "2026-01-01" }]);
    expect(out.map((o) => o.key)).toEqual(["amount daad stipend"]);
    expect(out[0]!.basis).toBe("zero_result");
    expect(utilityToCreate(signals, []).map((o) => o.key)).toContain("chevening deadline");
  });

  test("the combined report is deterministic and every item carries signal ids", () => {
    const a = demandReport(signals, [], "2026-03-10");
    expect(a).toEqual(demandReport([...signals].reverse(), [], "2026-03-10"));
    for (const t of a.topQuestions) expect(t.signalIds.length).toBeGreaterThan(0);
  });
});

test.describe("growth M19: external adapters are honest", () => {
  const xml = (urls: string[]) => `<urlset>${urls.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;

  test("sitemap adapter counts same-origin URLs via the injected fetcher and follows a sitemap index", async () => {
    const pages: Record<string, string> = {
      "https://p.test/sitemap.xml": `<sitemapindex><sitemap><loc>https://p.test/s1.xml</loc></sitemap><sitemap><loc>https://evil.test/s2.xml</loc></sitemap></sitemapindex>`,
      "https://p.test/s1.xml": xml(["https://p.test/a", "https://p.test/b", "https://evil.test/c"]),
    };
    const seen: string[] = [];
    const fetcher: Fetcher = async (u) => {
      seen.push(u);
      return { ok: u in pages, status: u in pages ? 200 : 404, text: async () => pages[u] ?? "" };
    };
    const out = await sitemapAdapter.fetchSignals!({ fetcher, siteUrl: "https://p.test/", today: "2026-03-10" });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: "sitemap_urls", value: 2, source_slug: "external.sitemap" });
    expect(seen).not.toContain("https://evil.test/s2.xml");
  });

  test("a failing sitemap yields no signal rather than a fabricated zero", async () => {
    const fetcher: Fetcher = async () => ({ ok: false, status: 500, text: async () => "" });
    expect(await sitemapAdapter.fetchSignals!({ fetcher, siteUrl: "https://p.test", today: "2026-03-10" })).toEqual([]);
  });

  test("unconnected sources are reported as not_connected and produce no signals", async () => {
    const fetcher: Fetcher = async () => ({ ok: false, status: 404, text: async () => "" });
    const runs = await runExternalAdapters({ fetcher, siteUrl: "https://p.test", today: "2026-03-10" });
    const nc = runs.filter((r) => r.status === "not_connected");
    expect(nc.map((r) => r.slug).sort()).toEqual(["external.bing_webmaster", "external.distribution_performance", "external.partner_responses", "external.provider_changes", "external.search_console"]);
    for (const r of nc) {
      expect(r.signals).toEqual([]);
      expect(r.note).toBeTruthy();
    }
    expect(ADAPTERS.filter((a) => a.status === "adapter_defined").every((a) => !a.fetchSignals)).toBe(true);
  });

  test("an adapter error is isolated and reported", async () => {
    const boom = { slug: "external.boom", describes: "x", status: "connected" as const, fetchSignals: async () => { throw new Error("network down"); } };
    const fetcher: Fetcher = async () => ({ ok: true, status: 200, text: async () => "" });
    const [r] = await runExternalAdapters({ fetcher, siteUrl: "https://p.test", today: "2026-03-10" }, [boom]);
    expect(r).toMatchObject({ status: "error", signals: [] });
  });

  test("the SQL source registry marks the same adapters as adapter_defined, and SQL refuses signals from them", async () => {
    const fs = await import("node:fs");
    const core = fs.readFileSync("supabase/migrations/0065_growth_core.sql", "utf8");
    for (const slug of ["external.search_console", "external.bing_webmaster", "external.provider_changes", "external.distribution_performance", "external.partner_responses"])
      expect(core).toMatch(new RegExp(`'${slug.replace(".", "\\.")}', 'external', '[^']+', 'adapter_defined'`));
    expect(fs.readFileSync("supabase/migrations/0069_growth_api.sql", "utf8")).toContain("growth:source_not_connected");
  });
});
