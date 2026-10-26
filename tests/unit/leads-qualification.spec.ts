import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { chooseOffer, dossierUsable, qualify, QUALIFY_AT, type LeadFacts } from "../../src/domain/leads/qualification";
import { briefingHtml, compileBriefing, DAILY_CAP, URGENT_CAP } from "../../src/domain/briefing/compile";
import { assessProvider, draftFromDossier, type QueueItem } from "../../src/lib/leads/service";
import { catalogueSummary } from "../../src/lib/leads/facts";
import type { Rpc } from "../../src/lib/partners/rpc";
import type { Opportunity } from "../../src/data/types";
import type { SectionView, Tile } from "../../src/lib/control-room/model";

const TODAY = "2026-10-26";
const facts = (o: Partial<LeadFacts> = {}): LeadFacts => ({
  asOf: TODAY,
  provider: { id: "provider:pa", name: "PA Foundation" },
  contact: { id: 7, kind: "email", blocker: "ok" },
  catalogue: { verifiedOpen: 4, openToNigeria: 3, closingWithin60d: 2, lastVerified: "2026-10-20", programmes: 3 },
  history: { cycles: 6, years: [2024, 2025, 2026], firstSeen: "2024-01-10" },
  demand: { days: 30, visitorDays: 60, saves: 9, applyStarts: 6 },
  relationship: { priorOutreach: 0, lastOutcome: "none", lastOutcomeAt: null, suppressed: false, openOutreach: false, widgetActive: false },
  ...o,
});

test.describe("qualification", () => {
  test("a provider with real inventory, interest, history and an eligible contact qualifies, with a plan built only from the facts", () => {
    const d = qualify(facts());
    expect(d.state).toBe("qualified");
    expect(d.score).toBeGreaterThanOrEqual(QUALIFY_AT);
    expect(d.offer).toBe("opportunity_feed");
    expect(d.conversion?.rationale).toContain("4 verified open opportunities");
    expect(d.conversion?.rationale).toContain("60 visitor-days");
    expect(d.conversion?.followUp).toEqual({ afterDays: 10, max: 1 });
    expect(d.contactId).toBe(7);
    expect(d.evidence.length).toBeGreaterThanOrEqual(3);
  });

  test("it is deterministic", () => {
    expect(qualify(facts())).toEqual(qualify(facts()));
  });

  test("a university with nothing verified and open is not a lead, however famous", () => {
    const d = qualify(facts({ catalogue: { verifiedOpen: 0, openToNigeria: 0, closingWithin60d: 0, lastVerified: null, programmes: 0 }, history: { cycles: 0, years: [], firstSeen: null } }));
    expect(d.state).toBe("not_a_fit");
    expect(d.conversion).toBeNull();
    expect(d.offer).toBeNull();
  });

  test("nothing open now but a recurring programme is 'not now' with a reason to come back", () => {
    const d = qualify(facts({ catalogue: { verifiedOpen: 0, openToNigeria: 0, closingWithin60d: 0, lastVerified: null, programmes: 0 } }));
    expect(d.state).toBe("not_now");
    expect(d.questions.join(" ")).toMatch(/next .* cycle/);
  });

  test("open opportunities that exclude Nigerian applicants are not a fit for our audience", () => {
    expect(qualify(facts({ catalogue: { verifiedOpen: 4, openToNigeria: 0, closingWithin60d: 2, lastVerified: "2026-10-20", programmes: 3 } })).state).toBe("not_a_fit");
  });

  test("no usable contact needs research and never reaches a draft", () => {
    expect(qualify(facts({ contact: null })).state).toBe("needs_research");
    const d = qualify(facts({ contact: { id: 7, kind: "email", blocker: "contact_domain_unverified" } }));
    expect(d.state).toBe("needs_research");
    expect(d.conversion).toBeNull();
  });

  test("suppressed, or declined within 180 days, is never contacted; an old decline is forgotten", () => {
    expect(qualify(facts({ relationship: { ...facts().relationship, suppressed: true } })).state).toBe("not_a_fit");
    expect(qualify(facts({ relationship: { ...facts().relationship, lastOutcome: "declined", lastOutcomeAt: "2026-08-01" } })).state).toBe("not_a_fit");
    expect(qualify(facts({ relationship: { ...facts().relationship, lastOutcome: "declined", lastOutcomeAt: "2026-01-01" } })).state).toBe("qualified");
  });

  test("an open outreach or a cool-down means wait", () => {
    expect(qualify(facts({ relationship: { ...facts().relationship, openOutreach: true } })).state).toBe("not_now");
    expect(qualify(facts({ contact: { id: 7, kind: "email", blocker: "cooldown_active" } })).state).toBe("not_now");
  });

  test("unknown demand earns no points and is stated as a question, never treated as zero interest or as interest", () => {
    const known = qualify(facts());
    const unknown = qualify(facts({ demand: { days: 30, visitorDays: null, saves: null, applyStarts: null } }));
    expect(unknown.criteria.find((c) => c.id === "demand")?.result).toBe("unknown");
    expect(unknown.score).toBeLessThan(known.score);
    expect(unknown.questions.join(" ")).toMatch(/privacy floor/);
  });

  test("weak evidence is 'not now' with the score and the bar stated", () => {
    const d = qualify(facts({ catalogue: { verifiedOpen: 3, openToNigeria: 1, closingWithin60d: 0, lastVerified: "2026-07-01", programmes: 1 }, history: { cycles: 1, years: [2026], firstSeen: null }, demand: { days: 30, visitorDays: null, saves: null, applyStarts: null } }));
    expect(d.state).toBe("not_now");
    expect(d.reason).toMatch(/below 55/);
  });

  test("offers follow the facts", () => {
    expect(chooseOffer(facts())).toBe("opportunity_feed");
    expect(chooseOffer(facts({ catalogue: { verifiedOpen: 1, openToNigeria: 1, closingWithin60d: 1, lastVerified: "2026-10-20", programmes: 1 } }))).toBe("readiness_resources");
    expect(chooseOffer(facts({ catalogue: { verifiedOpen: 1, openToNigeria: 1, closingWithin60d: 0, lastVerified: "2026-10-20", programmes: 1 } }))).toBe("funding_intelligence");
    expect(chooseOffer(facts({ catalogue: { verifiedOpen: 1, openToNigeria: 1, closingWithin60d: 0, lastVerified: "2026-10-20", programmes: 1 }, history: { cycles: 1, years: [2026], firstSeen: null } }))).toBeNull();
  });

  test("a dossier is usable only while qualified and under 14 days old", () => {
    expect(dossierUsable({ state: "qualified", assessedAt: "2026-10-20" }, TODAY)).toBe(true);
    expect(dossierUsable({ state: "qualified", assessedAt: "2026-10-01" }, TODAY)).toBe(false);
    expect(dossierUsable({ state: "not_now", assessedAt: TODAY }, TODAY)).toBe(false);
  });
});

const opp = (o: Partial<Opportunity> & { slug: string }): Opportunity => ({
  id: o.slug, title: "t", shortTitle: "t", summary: "s", provider: "PA", trust: "verified", country: "GB", continent: "europe", levels: [], fields: [], funding: "full" as never, amountText: "", deadline: "2026-12-01", badges: [],
  eligibility: { countries: "any" }, requirements: [], officialUrl: "https://pa.org", lastVerified: "2026-10-20", scamSignals: [], domain: { providerId: "provider:pa", programmeSlug: o.slug } as never, ...o,
} as Opportunity);

test.describe("service", () => {
  test("catalogue facts attribute by provider identity only, count verified open listings and audience fit", () => {
    const opps = [opp({ slug: "a" }), opp({ slug: "b", eligibility: { countries: ["GB"] } }), opp({ slug: "c", trust: "warning" as never, scamSignals: ["x"] as never }), opp({ slug: "d", deadline: "2026-01-01" }), opp({ slug: "e", domain: { providerId: "provider:other", programmeSlug: "e" } as never })];
    const s = catalogueSummary(opps, "provider:pa", TODAY);
    expect(s.catalogue).toMatchObject({ verifiedOpen: 2, openToNigeria: 1, programmes: 2 });
    expect(s.paths.sort()).toEqual(["/opportunities/a", "/opportunities/b"]);
  });

  test("assessing records the dossier the domain produced, and a draft only comes from a qualified one", async () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const queue: QueueItem[] = [];
    const rpc: Rpc = async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "leads_provider_facts") return { data: { history: { cycles: 4, years: [2024, 2025, 2026], firstSeen: null }, demand: { days: 30, visitorDays: 40, saves: 6, applyStarts: null }, contact: { id: 3, kind: "email", blocker: "ok" }, relationship: facts().relationship }, error: null };
      if (fn === "leads_record_dossier") return { data: { dossierId: "d1", state: args.p_state }, error: null };
      if (fn === "leads_queue") return { data: queue, error: null };
      if (fn === "leads_draft_outreach") return { data: { outreachId: "o1", contentHash: "h" }, error: null };
      return { data: null, error: { message: `unexpected ${fn}` } };
    };
    const opps = [opp({ slug: "a" }), opp({ slug: "b" }), opp({ slug: "c" })];
    const r = await assessProvider(rpc, opps, { id: "provider:pa", name: "PA Foundation" }, TODAY, "admin@x");
    expect(r.dossier.state).toBe("qualified");
    const rec = calls.find((c) => c.fn === "leads_record_dossier")!.args;
    expect(rec).toMatchObject({ p_provider: "provider:pa", p_state: "qualified", p_offer: "opportunity_feed", p_actor: "admin@x" });
    expect(calls.find((c) => c.fn === "leads_provider_facts")!.args.p_paths).toEqual(["/opportunities/a", "/opportunities/b", "/opportunities/c"]);

    expect((await draftFromDossier(rpc, opps, "https://providia.app", TODAY, { dossierId: "d1", actor: "admin@x" }))).toEqual({ ok: false, error: "dossier_not_current" });
    queue.push({ dossierId: "d1", providerId: "provider:pa", providerName: "PA Foundation", state: "not_now", reason: "", score: 30, offer: null, conversion: null, criteria: [], evidence: [], questions: [], assessedAt: TODAY, assessedBy: "x", outreach: null });
    expect((await draftFromDossier(rpc, opps, "https://providia.app", TODAY, { dossierId: "d1", actor: "admin@x" }))).toEqual({ ok: false, error: "dossier_not_qualified" });
    expect(calls.some((c) => c.fn === "leads_draft_outreach")).toBe(false);
    queue[0] = { ...queue[0]!, state: "qualified", offer: "opportunity_feed" };
    const ok = await draftFromDossier(rpc, opps, "https://providia.app", TODAY, { dossierId: "d1", actor: "admin@x" });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.body).toContain("3 verified opportunities");
    expect(calls.find((c) => c.fn === "leads_draft_outreach")!.args).toMatchObject({ p_dossier: "d1", p_actor: "admin@x" });
  });
});

const tile = (id: string, tone: Tile["tone"], state: Tile["state"] = "ok"): Tile => ({ id, label: id, state, value: "3", tone, definition: "d", window: "w", source: "s", asOf: TODAY, confidence: "c" });
const section = (id: string, tiles: Tile[], state: SectionView["state"] = "ok", reason?: string): SectionView => ({ id, title: id, summary: "", asOf: TODAY, state, reason, tiles, tables: [] });

test.describe("briefing", () => {
  test("critical tiles are urgent, attention tiles are daily, quiet tiles are not in the briefing", () => {
    const b = compileBriefing({ asOf: TODAY, sections: [section("platform", [tile("errors", "critical"), tile("jobs", "attention"), tile("fine", "neutral")])], pipeline: {}, interactions: null });
    expect(b.urgent.map((x) => x.key)).toEqual(["tile:platform:errors"]);
    expect(b.daily.map((x) => x.key)).toEqual(["tile:platform:jobs"]);
  });

  test("an unreadable platform or billing section is urgent; other unreadable sections are only noted", () => {
    const b = compileBriefing({ asOf: TODAY, sections: [section("platform", [], "unavailable", "timed out"), section("career", [], "unavailable", "x")], pipeline: {}, interactions: null });
    expect(b.urgent[0]?.key).toBe("section:platform");
    expect(b.notAvailable).toContain("career");
  });

  test("it never floods: urgent and daily are capped and the rest is counted", () => {
    const many = Array.from({ length: 20 }, (_, i) => tile(`t${i}`, i < 10 ? "critical" : "attention"));
    const b = compileBriefing({ asOf: TODAY, sections: [section("platform", many)], pipeline: {}, interactions: null });
    expect(b.urgent).toHaveLength(URGENT_CAP);
    expect(b.urgentMore).toBe(10 - URGENT_CAP);
    expect(b.daily.length).toBeLessThanOrEqual(DAILY_CAP);
  });

  test("lead decisions come first, each with what to do and where", () => {
    const b = compileBriefing({ asOf: TODAY, sections: [section("platform", [tile("jobs", "attention")])], pipeline: { draftsAwaitingApproval: 2, followUpsDue: 1, qualifiedUndrafted: 3, replies30d: 1, agreed30d: 1 }, interactions: null });
    expect(b.daily[0]).toMatchObject({ key: "leads:drafts", href: "/admin/leads" });
    expect(b.daily.every((x) => x.action.length > 10 && x.href.startsWith("/admin"))).toBe(true);
    expect(b.daily.at(-1)?.key).toBe("tile:platform:jobs");
  });

  test("missing parts are reported, not hidden, and the email escapes everything", () => {
    const b = compileBriefing({ asOf: TODAY, sections: [section("platform", [{ ...tile("e", "critical"), label: "<script>alert(1)</script>" }])], pipeline: null, interactions: null });
    expect(b.notAvailable).toEqual(expect.arrayContaining(["Lead pipeline", "User interactions"]));
    const html = briefingHtml(b, "https://providia.app", "daily");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("https://providia.app/admin/control-room");
  });

  test("usage shows pages and actions with the privacy count", () => {
    const b = compileBriefing({ asOf: TODAY, sections: [], pipeline: {}, interactions: { days: 7, pages: [{ path: "/opportunities/x", visitorDays: 40 }], events: [{ event: "save_scholarship", visitorDays: 12 }], hiddenPages: 3, hiddenEvents: 1, floor: 5 } });
    expect(b.usage).toMatchObject({ hidden: 4 });
    expect(briefingHtml(b, "https://providia.app", "daily")).toContain("save scholarship: 12");
  });
});

test.describe("migration contract", () => {
  const sql = readFileSync("supabase/migrations/0114_lead_qualification.sql", "utf8");
  test("the database enforces the rule, not just the app", () => {
    expect(sql).toContain("outreach_requires_dossier");
    expect(sql).toMatch(/create trigger growth_outreach_dossier_gate before insert or update on public\.growth_outreach/);
    expect(sql).toMatch(/check \(\s*state <> 'qualified' or \(score >= 55/);
    expect(sql).toContain("lead_dossiers_immutable");
    expect(sql).toMatch(/case when v_vd >= 5 then v_vd end/);
    for (const fn of [...sql.matchAll(/create or replace function public\.((?:leads|briefing)_[a-z_]+)\(/g)].map((m) => m[1]!)) {
      expect(sql, fn).toMatch(new RegExp(`revoke all on function public\\.${fn}\\(`));
    }
  });
  test("every database function the leads code calls is defined by the migration", () => {
    const defined = new Set([...sql.matchAll(/create or replace function public\.([a-z_]+)\(/g)].map((m) => m[1]!));
    const code = ["src/lib/leads/service.ts", "src/lib/leads/facts.ts", "src/lib/briefing/server.ts", "src/app/api/cron/briefing/[job]/route.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
    const used = new Set([...code.matchAll(/"((?:leads|briefing)_[a-z_]+)"/g)].map((m) => m[1]!));
    expect(used.size).toBeGreaterThan(6);
    for (const fn of used) expect(defined.has(fn), fn).toBe(true);
  });
});
