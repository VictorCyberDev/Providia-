import { expect, test } from "@playwright/test";
import { loadAllSections, loadSection, readSection, SECTION_FUNCTION, SECTION_IDS, type LoaderDeps, type ReadModelClient } from "../../src/lib/control-room/loader";
import * as fx from "./controlroom-fixtures";

const RAW: Record<string, () => unknown> = {
  control_room_opportunity: fx.opportunityRaw,
  control_room_verification: fx.verificationRaw,
  control_room_billing: fx.billingRaw,
  control_room_learning: fx.learningRaw,
  control_room_career: fx.careerRaw,
  control_room_mastery: fx.masteryRaw,
  control_room_growth: fx.growthRaw,
  control_room_discovery: fx.discoveryRaw,
  control_room_platform: fx.platformRaw,
};

const client = (override: Record<string, () => Promise<unknown>> = {}): ReadModelClient & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    async read(fn) {
      calls.push(fn);
      if (override[fn]) return override[fn]!();
      return RAW[fn]!();
    },
  };
};

const quality = { report: { counts: {} as never, matrixTotal: 1, authoredSlugs: ["a"], missingSlugs: [], results: [{ slug: "a", ok: true, problems: [] }], crossCourseProblems: [], passing: 1 }, matrix: [{ slug: "a", school: "ai", schoolName: "AI" }], courses: [{ slug: "a", title: "A", version: "1.0.0", reviewVolatility: "low" as const, lastReviewed: "2026-09-01" }] };
const deps = (c: ReadModelClient, extra: Partial<LoaderDeps> = {}): LoaderDeps => ({
  client: c,
  now: () => new Date(fx.AS_OF),
  timeoutMs: 200,
  loadCourseQuality: () => quality,
  loadSitemapCounts: () => fx.sitemaps,
  ...extra,
});

test.describe("control room loader: section isolation", () => {
  test("each section calls exactly its own read model", async () => {
    const c = client();
    await loadAllSections(deps(c));
    expect([...c.calls].sort()).toEqual(SECTION_IDS.map((id) => SECTION_FUNCTION[id]).sort());
  });

  test("a section whose query errors shows 'unavailable: <reason>' and every other section still renders", async () => {
    const c = client({ control_room_billing: async () => { throw new Error("canceling statement due to statement timeout"); } });
    const views = await loadAllSections(deps(c));
    expect(views).toHaveLength(9);
    const billing = views.find((v) => v.id === "billing")!;
    expect(billing).toMatchObject({ state: "unavailable", reason: "unavailable: canceling statement due to statement timeout", tiles: [], tables: [] });
    for (const v of views.filter((x) => x.id !== "billing")) expect(v.state, v.id).not.toBe("unavailable");
  });

  test("a hung query is cut off at the timeout and does not block the other sections", async () => {
    const c = client({ control_room_growth: () => new Promise(() => {}) });
    const started = Date.now();
    const views = await loadAllSections(deps(c, { timeoutMs: 150 }));
    expect(Date.now() - started).toBeLessThan(2000);
    expect(views.find((v) => v.id === "growth")).toMatchObject({ state: "unavailable", reason: "unavailable: timed out after 150 ms" });
    expect(views.filter((v) => v.state !== "unavailable")).toHaveLength(8);
  });

  test("the timeout aborts the signal handed to the client", async () => {
    let aborted = false;
    const slow: ReadModelClient = { read: (_fn, signal) => new Promise((_, reject) => { signal.addEventListener("abort", () => { aborted = true; reject(new Error("aborted")); }); }) };
    await expect(readSection(slow, "control_room_career", 50)).rejects.toThrow();
    expect(aborted).toBe(true);
  });

  test("a malformed response is unavailable, not a crash or an empty success", async () => {
    for (const bad of [null, "text", { as_of: 1 }, { as_of: fx.AS_OF }, { as_of: fx.AS_OF, metrics: "x" }]) {
      const v = await loadSection("career", deps(client({ control_room_career: async () => bad })));
      expect(v.state).toBe("unavailable");
      expect(v.reason).toContain("unexpected shape");
    }
  });

  test("a response whose metrics are all missing yields unavailable tiles, never zeros", async () => {
    const v = await loadSection("mastery", deps(client({ control_room_mastery: async () => ({ as_of: fx.AS_OF, metrics: {} }) })));
    expect(v.tiles.length).toBeGreaterThan(0);
    for (const t of v.tiles) expect(t).toMatchObject({ state: "unavailable", value: null });
  });

  test("a single metric that is not connected degrades only that tile", async () => {
    const raw = fx.opportunityRaw();
    raw.metrics.queue = fx.notConnected("public.collected_posts");
    const v = await loadSection("opportunity", deps(client({ control_room_opportunity: async () => raw })));
    expect(v.state).toBe("partial");
    expect(v.tiles.find((t) => t.id === "queue")).toMatchObject({ state: "not_connected", value: null });
    expect(v.tiles.find((t) => t.id === "cycles-live")!.state).toBe("ok");
  });

  test("learning keeps its course-quality tiles when the database read fails, and the database tiles when the content read throws", async () => {
    const a = await loadSection("learning", deps(client({ control_room_learning: async () => { throw new Error("connection refused"); } })));
    expect(a.state).toBe("partial");
    expect(a.tiles.find((t) => t.id === "course-gate")!.state).toBe("ok");
    expect(a.tiles.find((t) => t.id === "enrollments")).toMatchObject({ state: "unavailable", value: null });
    const b = await loadSection("learning", deps(client(), { loadCourseQuality: () => { throw new Error("content/courses missing"); } }));
    expect(b.tiles.find((t) => t.id === "course-gate")).toMatchObject({ state: "unavailable", reason: "unavailable: content/courses missing" });
    expect(b.tiles.find((t) => t.id === "enrollments")!.state).toBe("ok");
    const c = await loadSection("learning", deps(client(), { loadCourseQuality: undefined }));
    expect(c.tiles.find((t) => t.id === "course-gate")!.state).toBe("unavailable");
  });

  test("discovery keeps IndexNow when the sitemap loader throws, and sitemaps when the database read fails", async () => {
    const a = await loadSection("discovery", deps(client(), { loadSitemapCounts: () => { throw new Error("entity index failed"); } }));
    expect(a.tiles.find((t) => t.id === "sitemap-urls")!.state).toBe("unavailable");
    expect(a.tiles.find((t) => t.id === "indexnow")!.state).toBe("ok");
    const b = await loadSection("discovery", deps(client({ control_room_discovery: async () => { throw new Error("boom"); } })));
    expect(b.tiles.find((t) => t.id === "sitemap-urls")!.state).toBe("ok");
    expect(b.tiles.find((t) => t.id === "indexnow")!.state).toBe("unavailable");
    expect(b.tiles.find((t) => t.id === "search-console")!.state).toBe("not_connected");
  });

  test("error reasons are bounded and single-line", async () => {
    const v = await loadSection("platform", deps(client({ control_room_platform: async () => { throw new Error("x\n".repeat(500)); } })));
    expect(v.reason!.length).toBeLessThan(230);
    expect(v.reason).not.toContain("\n");
  });

  test("a builder bug is contained to its section", async () => {
    // billing builder receives metrics of the wrong type: it must degrade, not throw.
    const v = await loadSection("billing", deps(client({ control_room_billing: async () => ({ as_of: fx.AS_OF, metrics: { plan_states: fx.ok("nonsense"), payments_by_status: fx.ok(7), recurring: fx.ok(null), webhooks: fx.ok([]) } }) })));
    expect(["ok", "partial", "unavailable"]).toContain(v.state);
    for (const t of v.tiles) expect(t.state === "ok" ? true : t.value === null).toBe(true);
  });
});
