import { expect, test } from "@playwright/test";
import type { Opportunity } from "../../src/data/types";
import type { LearningPath } from "../../src/domain/learn/path";
import { parseWidgetParams } from "../../src/domain/partners/widgets";
import { buildWidgetModel, openVerified, type WidgetDeps } from "../../src/lib/widgets/data";
import { renderWidget } from "../../src/lib/widgets/render";

const dom = (slug: string) => ({ providerId: "provider:pa", providerSlug: "pa", programmeId: `programme:pa:${slug}`, programmeSlug: slug, cycleId: `c-${slug}`, cycleKey: "1", kind: "scholarship" as const, legacySlug: slug });
const opp = (slug: string, over: Partial<Opportunity> = {}): Opportunity =>
  ({ id: slug, slug, title: `Title ${slug}`, shortTitle: slug, summary: "s", provider: "PA Foundation", trust: "verified", country: "NG", continent: "africa", levels: ["undergraduate"], fields: ["any"], funding: "full", amountText: "Full tuition", deadline: "2026-06-01", badges: [], eligibility: { countries: "any" }, requirements: [], officialUrl: "https://pa.org", lastVerified: "2026-02-20", scamSignals: [], ...over }) as Opportunity;

const path = (id: string, courses: string[]): LearningPath => ({ id, title: `Path ${id}`, summary: "A roadmap of courses. ".repeat(6), school: "ai", roles: ["r"], steps: courses.map((course, i) => ({ course, ...(i === 1 ? { optional: true } : {}) })), skillsGained: ["ai.x"], proofGenerated: ["p"] }) as unknown as LearningPath;
const deps = (opps: Opportunity[], extra: Partial<WidgetDeps> = {}): WidgetDeps => ({ opportunities: opps, today: "2026-03-01", paths: [], courses: [], ...extra });
const params = (q = "") => parseWidgetParams(new URLSearchParams(q));

test.describe("widget data: public, verified, open, in a fixed order", () => {
  test("only verified, open listings that are not scam warnings are shown; past deadlines and unverified ones are not", () => {
    const list = openVerified([
      opp("ok"), opp("past", { deadline: "2026-02-28" }), opp("today", { deadline: "2026-03-01" }), opp("unverified", { trust: "unverified" }),
      opp("warning", { trust: "warning", scamSignals: ["asks-payment"] }), opp("flagged", { scamSignals: ["asks-payment"] }), opp("baddate", { deadline: "soon" }),
    ], "2026-03-01");
    expect(list.map((o) => o.slug)).toEqual(["today", "ok"]);
  });

  test("order is nearest deadline then title, whatever the funding, plus status or sponsorship", () => {
    const list = openVerified([opp("b", { deadline: "2026-05-01" }), opp("a", { deadline: "2026-05-01" }), opp("sponsored", { sponsored: true, deadline: "2026-09-01" }), opp("early", { deadline: "2026-04-01", funding: "travel" })], "2026-03-01");
    expect(list.map((o) => o.slug)).toEqual(["early", "a", "b", "sponsored"]);
  });

  test("rows carry only public listing facts and a same-site path", () => {
    const m = buildWidgetModel("opportunities", params(), deps([opp("x", { domain: dom("x-programme") })]));
    expect(m.widget === "opportunities" && m.rows[0]).toEqual({ title: "Title x", provider: "PA Foundation", deadline: "2026-06-01", daysLeft: 92, funding: "Fully funded", amount: "Full tuition", verifiedOn: "2026-02-20", path: "/opportunities/x-programme" });
    expect(Object.keys((m as { rows: object[] }).rows[0]!).sort()).toEqual(["amount", "daysLeft", "deadline", "funding", "path", "provider", "title", "verifiedOn"]);
  });

  test("limit, level and field filters apply; unknown values fall back to defaults", () => {
    const opps = [opp("u", { levels: ["undergraduate"], fields: ["law"] }), opp("p", { levels: ["postgraduate"], fields: ["engineering"] }), opp("any", { levels: ["postgraduate"], fields: ["any"] })];
    const slugs = (q: string) => (buildWidgetModel("opportunities", params(q), deps(opps)) as { rows: Array<{ path: string }> }).rows.map((r) => r.path.split("/").pop());
    expect(slugs("level=postgraduate")).toEqual(["any", "p"]); // same deadline: by title
    expect(slugs("field=law")).toEqual(["any", "u"]); // a listing open to any field matches every field
    expect(slugs("limit=1")).toHaveLength(1);
    expect(slugs("level=nonsense&field=nonsense")).toHaveLength(3);
    expect((buildWidgetModel("opportunities", params("limit=1"), deps(opps)) as { total: number }).total).toBe(3);
  });

  test("funding: fully funded first, then by deadline, and only listings with a funding type", () => {
    const m = buildWidgetModel("funding", params(), deps([opp("stip", { funding: "stipend", deadline: "2026-04-01" }), opp("full", { funding: "full", deadline: "2026-08-01" }), opp("part", { funding: "partial", deadline: "2026-05-01" })]));
    expect(m.widget === "funding" && m.rows.map((r) => r.funding)).toEqual(["Fully funded", "Partly funded", "Stipend"]);
    expect(m.widget === "funding" && m.fullyFunded).toBe(1);
    expect(m.widget === "funding" && m.total).toBe(3);
  });

  test("readiness counts come from the listings themselves and only from CONFIRMED requirements", () => {
    const req = (doc: string, status: "confirmed" | "verify") => ({ doc, label: doc, status });
    const m = buildWidgetModel("readiness", params(), deps([
      opp("a", { requirements: [req("transcript", "confirmed"), req("cv", "confirmed"), req("passport", "verify")] }),
      opp("b", { requirements: [req("transcript", "confirmed"), req("transcript", "confirmed")] }),
      opp("c", { requirements: [req("passport", "verify")] }), // nothing confirmed: not counted at all
      opp("d", { requirements: [] }),
      opp("e", { requirements: [req("transcript", "confirmed")], trust: "unverified" }),
    ]));
    expect(m.widget === "readiness" && m.basedOn).toBe(2);
    expect(m.widget === "readiness" && m.items).toEqual([{ label: "Academic transcript", count: 2 }, { label: "CV", count: 1 }]);
    const html = renderWidget(m, { siteUrl: "https://providia.app", key: null, theme: "auto" });
    expect(html).toContain("Asked for by 2 of 2");
    expect(html).not.toMatch(/passport/i); // unconfirmed requirements are never stated as fact
  });

  test("an empty result says so honestly instead of showing placeholder data", () => {
    for (const w of ["opportunities", "funding", "readiness"] as const) {
      const html = renderWidget(buildWidgetModel(w, params(), deps([])), { siteUrl: "https://providia.app", key: null, theme: "auto" });
      expect(html, w).toMatch(/No verified, open listings|no open, verified listings/i);
      expect(html).not.toMatch(/lorem|coming soon|sample/i);
    }
  });

  test("roadmap lists only published courses and says how many are published; a roadmap with none is not invented", () => {
    const courses = [{ slug: "python-fundamentals", title: "Python fundamentals", estimatedHours: 12 }, { slug: "ai-fundamentals", title: "AI fundamentals", estimatedHours: 8 }];
    const paths = [path("ai-agents", ["python-fundamentals", "ai-fundamentals", "not-written-yet"])];
    const list = buildWidgetModel("roadmap", params(), deps([], { paths, courses }));
    expect(list.widget === "roadmap" && list.paths).toEqual([{ id: "ai-agents", title: "Path ai-agents", steps: 3 }]);
    const m = buildWidgetModel("roadmap", params("path=ai-agents"), deps([], { paths, courses }));
    expect(m.widget === "roadmap" && m.selected).toMatchObject({ published: 2, total: 3, steps: [{ slug: "python-fundamentals", title: "Python fundamentals", hours: 12, optional: false }, { slug: "ai-fundamentals", title: "AI fundamentals", hours: 8, optional: true }] });
    const html = renderWidget(m, { siteUrl: "https://providia.app", key: null, theme: "auto" });
    expect(html).toContain("2 of this roadmap's 3 courses are published so far");
    expect(html).not.toContain("not-written-yet");
    expect(html).toContain('href="https://providia.app/learn/python-fundamentals?utm_source=embed');
    const unknown = buildWidgetModel("roadmap", params("path=nope"), deps([], { paths, courses }));
    expect(unknown.widget === "roadmap" && unknown.selected).toBeNull();
  });

  test("the roadmap picker keeps the visitor's key, theme and resize inside the same widget", () => {
    const m = buildWidgetModel("roadmap", params(), deps([], { paths: [path("p-one", ["a", "b", "c"])], courses: [] }));
    const html = renderWidget(m, { siteUrl: "https://providia.app", key: "pk_abcdefgh1234", theme: "dark", script: "/*s*/" });
    expect(html).toContain('href="/embed/v1/roadmap?path=p-one&amp;key=pk_abcdefgh1234&amp;theme=dark&amp;resize=1"');
  });

  test("the widgets expose no personal or account data: model keys are fixed", () => {
    const keys = (w: Parameters<typeof buildWidgetModel>[0]) => Object.keys(buildWidgetModel(w, params(), deps([opp("a")], { paths: [path("p", ["a", "b", "c"])], courses: [] }))).sort();
    expect(keys("opportunities")).toEqual(["rows", "total", "widget"]);
    expect(keys("funding")).toEqual(["fullyFunded", "rows", "total", "widget"]);
    expect(keys("readiness")).toEqual(["basedOn", "items", "widget"]);
    expect(keys("roadmap")).toEqual(["paths", "selected", "widget"]);
  });
});
