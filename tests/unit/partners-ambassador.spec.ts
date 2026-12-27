import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { AMBASSADOR_STATUSES, buildDashboard, canTransition, cell, DASHBOARD_KEYS, transitionAllowedFor, TRANSITIONS, type Cell, type RawDashboard } from "../../src/domain/partners/ambassador";
import { applyAsAmbassador, createAmbassadorLink, dashboardFor, selfTransition, type AmbassadorApplicationInput } from "../../src/lib/partners/ambassadors";
import type { Rpc } from "../../src/lib/partners/rpc";

const sql = readFileSync("supabase/migrations/0077_campus_ambassadors.sql", "utf8");
const sqlV2 = readFileSync("supabase/migrations/0124_ambassador_funnel_v2.sql", "utf8");
const c = (n: number | null): Cell => cell(n);
const raw = (over: Partial<RawDashboard> = {}): RawDashboard => ({
  status: "active", k: 5, visits: 120,
  totals: { signups: c(14), activated: c(8), outcomes: c(5) },
  breakdown: [
    { channel: "whatsapp", campaign: "freshers", signups: c(9), activated: c(6), outcomes: c(5) },
    { channel: "campus_group", campaign: "freshers", signups: c(5), activated: c(2), outcomes: c(0) },
  ],
  ...over,
});
const application = (over: Partial<AmbassadorApplicationInput> = {}): AmbassadorApplicationInput => ({
  name: "Chidera Okafor",
  email: "chidera@example.com",
  institution: "University of Lagos",
  role: "Student leader",
  primaryChannel: "WhatsApp",
  experience: "I lead a student community and have organised opportunity-sharing sessions.",
  motivation: "I want to help my community discover credible opportunities and act on them.",
  first30Days: "I would run two focused campus sessions and distribute tracked campaigns through trusted groups.",
  ...over,
});

test.describe("campus ambassadors: status graph", () => {
  test("applied -> approved -> active -> paused, with rejection only where allowed, and no skipping", () => {
    expect(AMBASSADOR_STATUSES).toEqual(["applied", "approved", "active", "paused", "rejected"]);
    expect(canTransition("applied", "approved")).toBe(true);
    expect(canTransition("applied", "active")).toBe(false);
    expect(canTransition("applied", "paused")).toBe(false);
    expect(canTransition("approved", "active")).toBe(true);
    expect(canTransition("active", "paused")).toBe(true);
    expect(canTransition("paused", "active")).toBe(true);
    expect(canTransition("paused", "rejected")).toBe(true);
    expect(canTransition("active", "rejected")).toBe(false);
    for (const to of AMBASSADOR_STATUSES) expect(canTransition("rejected", to), `rejected->${to}`).toBe(false);
    for (const s of AMBASSADOR_STATUSES) expect(canTransition(s, s)).toBe(false);
  });

  test("the SQL trigger encodes exactly this graph", () => {
    const guard = /create or replace function public\.ambassador_status_guard[\s\S]*?end \$\$;/.exec(sql)![0];
    for (const [from, tos] of Object.entries(TRANSITIONS)) for (const to of tos) expect(guard, `${from}->${to}`).toContain(`old.status = '${from}'`);
    expect(guard).toContain("old.status = 'applied' and new.status in ('approved', 'rejected')");
    expect(guard).toContain("old.status = 'approved' and new.status in ('active', 'paused')");
    expect(guard).toContain("old.status = 'active' and new.status = 'paused'");
    expect(guard).toContain("old.status = 'paused' and new.status in ('active', 'rejected')");
  });

  test("an ambassador can start and pause themselves; approvals, rejections and un-pausing are admin decisions", () => {
    expect(transitionAllowedFor("approved", "active", "self")).toBe(true);
    expect(transitionAllowedFor("active", "paused", "self")).toBe(true);
    expect(transitionAllowedFor("applied", "approved", "self")).toBe(false);
    expect(transitionAllowedFor("paused", "active", "self")).toBe(false);
    expect(transitionAllowedFor("paused", "rejected", "self")).toBe(false);
    expect(transitionAllowedFor("applied", "approved", "admin")).toBe(true);
    expect(transitionAllowedFor("rejected", "active", "admin")).toBe(false);
  });
});

test.describe("campus ambassadors: aggregate dashboard with k-anonymity", () => {
  test("cells under k are hidden as {count: null, suppressed: true}", () => {
    expect(cell(4)).toEqual({ count: null, suppressed: true });
    expect(cell(5)).toEqual({ count: 5, suppressed: false });
    expect(cell(0)).toEqual({ count: null, suppressed: true });
    expect(cell(null)).toEqual({ count: null, suppressed: true });
    expect(cell(Number.NaN)).toEqual({ count: null, suppressed: true });
  });

  test("a count the database let through is re-checked here: the browser never receives anything under k", () => {
    const leaked = raw({ totals: { signups: { count: 3, suppressed: false }, activated: c(8), outcomes: c(5) } });
    const d = buildDashboard(leaked);
    expect(d.totals.signups).toEqual({ count: null, suppressed: true });
    expect(buildDashboard(raw({ k: 1, totals: { signups: { count: 2, suppressed: false }, activated: c(8), outcomes: c(5) } })).totals.signups.suppressed).toBe(true);
    expect(buildDashboard(raw({ k: 1 })).k).toBe(5);
  });

  test("complementary suppression: one hidden cell cannot be recovered by subtracting from the total", () => {
    const d = buildDashboard(raw({
      totals: { signups: c(12), activated: c(8), outcomes: c(5) },
      breakdown: [
        { channel: "whatsapp", campaign: "freshers", signups: c(9), activated: c(6), outcomes: c(5) },
        { channel: "campus_group", campaign: "freshers", signups: c(3), activated: c(2), outcomes: c(0) },
        { channel: "x", campaign: "freshers", signups: c(7), activated: c(5), outcomes: c(0) },
      ],
    }));
    const hidden = d.breakdown.filter((r) => r.signups.suppressed);
    expect(hidden.length).toBeGreaterThanOrEqual(2);
    expect(d.breakdown.find((r) => r.channel === "x")!.signups.suppressed).toBe(true);
    expect(d.breakdown.find((r) => r.channel === "whatsapp")!.signups.count).toBe(9);
  });

  test("a hidden total hides every row of that column; a lone visible row is not enough to infer a hidden one", () => {
    const d = buildDashboard(raw({ totals: { signups: c(3), activated: c(8), outcomes: c(5) } }));
    for (const r of d.breakdown) expect(r.signups.suppressed).toBe(true);
    expect(d.totals.activated.count).toBe(8);
  });

  test("the dashboard contains only aggregate keys: no person, no date per person, no contact detail", () => {
    const d = buildDashboard(raw());
    expect(Object.keys(d).sort()).toEqual([...DASHBOARD_KEYS].sort());
    const text = JSON.stringify(d);
    expect(text).not.toMatch(/@|uuid|user_id|referred|email|name|signed_up|activated_at|occurred|phone|ip/i);
    for (const r of d.breakdown) expect(Object.keys(r).sort()).toEqual(["activated", "campaign", "channel", "outcomes", "signups"]);
    expect(d.note).toMatch(/under 5 people are hidden/);
  });

  test("SQL: every user-derived cell passes through k_cell, and the function returns no per-person field", () => {
    const fn = /create or replace function public\.ambassador_dashboard[\s\S]*?end \$\$;/.exec(sql)![0];
    expect([...fn.matchAll(/public\.k_cell\(/g)].length).toBe(6);
    expect(fn).not.toMatch(/referred_id[^)]*\)\s*(as|,)\s*'?(id|user)/i);
    expect(fn).toMatch(/where ambassador_id = a\.id|where at\.ambassador_id = a\.id|l\.ambassador_id = a\.id/);
    expect(fn).toMatch(/status in \('pending', 'activated'\)/);
    expect(sql).toMatch(/\('referral_k_min', '5'/);
  });

  test("an ambassador is always the signed-in user: the service never takes a user id from a request", async () => {
    const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const rpc: Rpc = async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "ambassador_dashboard") return { data: raw(), error: null };
      if (fn === "ambassador_overview") return { data: { applied: true, ambassadorId: "amb-1", status: "approved" }, error: null };
      return { data: { code: "abcdef1234", created: true, ambassadorId: "amb-1", status: "applied" }, error: null };
    };
    await dashboardFor(rpc, "session-user");
    await createAmbassadorLink(rpc, "session-user", { campaign: "freshers" });
    await applyAsAmbassador(rpc, "session-user", application());
    expect(await selfTransition(rpc, "session-user", "active")).toEqual({ ok: true, status: "active" });
    expect(await selfTransition(rpc, "session-user", "paused")).toEqual({ ok: false, error: "bad_transition" });
    for (const call of calls.filter((x) => x.fn !== "ambassador_transition")) expect(Object.values(call.args)).toContain("session-user");
    expect(calls.find((x) => x.fn === "ambassador_transition")!.args).toMatchObject({ p_id: "amb-1", p_to: "active", p_actor: "self" });
  });

  test("application v2 validates qualification fields and allows optional human-readable geography", async () => {
    const rpc: Rpc = async () => ({ data: { ambassadorId: "a", status: "applied", created: true }, error: null });
    expect(await applyAsAmbassador(rpc, "u", application({ institution: "x" }))).toEqual({ ok: false, error: "bad_institution" });
    expect(await applyAsAmbassador(rpc, "u", application({ country: "x".repeat(81) }))).toEqual({ ok: false, error: "bad_country" });
    expect(await applyAsAmbassador(rpc, "u", application({ experience: "too short" }))).toEqual({ ok: false, error: "bad_experience" });
    expect(await applyAsAmbassador(rpc, "u", application({ motivation: "x".repeat(801) }))).toEqual({ ok: false, error: "bad_motivation" });
    expect(await applyAsAmbassador(rpc, "u", application({ first30Days: "too short" }))).toEqual({ ok: false, error: "bad_plan" });
    expect((await applyAsAmbassador(rpc, "u", application({ country: "Nigeria" }))).ok).toBe(true);
    expect(sqlV2).toContain("ambassador_apply_v2");
    expect(sqlV2).toContain("application_source");
    expect(await createAmbassadorLink(rpc, "u", { campaign: "" })).toEqual({ ok: false, error: "bad_campaign" });
    expect(await createAmbassadorLink(rpc, "u", { campaign: "Bad Campaign" })).toEqual({ ok: false, error: "bad_campaign" });
    expect(await createAmbassadorLink(rpc, "u", { campaign: "ok", channel: "evil" })).toEqual({ ok: false, error: "bad_channel" });
  });
});

test.describe("campus ambassadors: resources are versioned and approved before use", () => {
  test("SQL: approved versions are immutable and ambassadors only ever read approved ones", () => {
    expect(sql).toMatch(/partners:approved_version_immutable/);
    expect(sql).toMatch(/constraint ambassador_resource_versions_approved check \(status = 'draft' or \(nullif\(btrim\(approved_by\), ''\) is not null and approved_at is not null\)\)/);
    const overview = /create or replace function public\.ambassador_overview[\s\S]*?end \$\$;/.exec(sql)![0];
    expect(overview).toMatch(/x\.status = 'approved'/);
    expect(overview).toMatch(/a\.status = 'active'/);
    expect(sql).toMatch(/asset_url ~ '\^https:\/\/'/);
  });
});
