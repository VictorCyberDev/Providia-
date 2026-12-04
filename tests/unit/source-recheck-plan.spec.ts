import { expect, test } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAuthoritativeSource, planRecheck, recheckSource, type RecheckContext, type RecheckTarget } from "../../src/lib/sources/recheck";
import type { SafeFetchResult } from "../../src/lib/sources/safe-fetch";
import { isSafePublicUrl } from "../../src/lib/collector/observe";
import { fingerprintFact } from "../../src/domain/sources/facts";

const FILLER = "The programme supports outstanding applicants from eligible countries with tuition, a stipend and travel. Applicants must hold a first degree and meet the language requirements described below. ".repeat(3);
const page = (body: string) => `<html><head><title>Call</title></head><body><main><h1>Call for applications</h1><p>${FILLER}</p>${body}</main></body></html>`;
const target: RecheckTarget = { cycleId: "cycle:t-1", slug: "t-1", url: "https://example.org/apply", deadline: "2026-12-01" };
const ctx = (over: Partial<RecheckContext> = {}): RecheckContext => ({
  cycleStatus: "live",
  providerDomains: [],
  canonical: { deadline: "2026-12-01", opens_on: null, application_url: null, status: "open" },
  strictVerified: false,
  verifiedFactKeys: [],
  health: null,
  lastKnownGoodSnapshotId: null,
  previousFacts: [],
  previousAmbiguous: [],
  ...over,
});
const ok = (body: string, over: Partial<Extract<SafeFetchResult, { ok: true }>> = {}): SafeFetchResult => ({ ok: true, finalUrl: "https://example.org/apply", status: 200, contentType: "text/html", body: page(body), bytes: 1000, truncated: false, redirects: [], address: "93.184.216.34", attempts: 1, ...over });
const fail = (reason: Extract<SafeFetchResult, { ok: false }>["reason"], status?: number): SafeFetchResult => ({ ok: false, reason, detail: reason, ...(status ? { status } : {}), redirects: [], attempts: 1 });
const rec = (p: ReturnType<typeof planRecheck>) => {
  if (p.action !== "record") throw new Error(`expected record, got skip: ${p.detail}`);
  return p;
};

test.describe("authority: only known authoritative sources are rechecked", () => {
  test("a verified provider domain pins where rechecks may go", () => {
    expect(isAuthoritativeSource("https://example.org/apply", []).ok).toBe(true);
    expect(isAuthoritativeSource("https://apply.example.org/x", ["example.org"]).ok).toBe(true);
    expect(isAuthoritativeSource("https://evil.org/apply", ["example.org"]).ok).toBe(false);
    expect(isAuthoritativeSource("https://example.org.evil.com/", ["example.org"]).ok).toBe(false);
    expect(isAuthoritativeSource("http://example.org/", []).ok).toBe(false);
    expect(isAuthoritativeSource("https://127.0.0.1/", []).ok).toBe(false);
    expect(isSafePublicUrl("https://169.254.169.254/")).toBe(false);
  });
});

test.describe("planRecheck", () => {
  test("a readable page with the same facts: available, healthy, deadline found, no changes", () => {
    const p = rec(planRecheck(target, ctx(), ok("<p>Application deadline: 1 December 2026. Applications are open.</p>")));
    expect(p.args).toMatchObject({ p_available: true, p_health_state: "healthy", p_redirect_scope: "none", p_changes: [], p_cycle_id: "cycle:t-1", p_normalized_url: "https://example.org/apply" });
    expect(p.args.p_facts.map((f) => f.key).sort()).toEqual(["deadline", "status"]);
    expect(p.summary).toMatchObject({ available: true, deadlineFound: true, factsAccepted: true, closedSeen: false });
    expect(p.args.p_content_hash).toMatch(/^[a-f0-9]{64}$/);
  });

  test("a deadline that moved is a material, fact-level change against the last-known-good facts", () => {
    const c = ctx({ lastKnownGoodSnapshotId: 7, previousFacts: [{ key: "deadline", value: "2026-12-01", fingerprint: fingerprintFact("deadline", "2026-12-01") }, { key: "status", value: "open", fingerprint: fingerprintFact("status", "open") }] });
    const p = rec(planRecheck(target, c, ok("<p>Application deadline: 15 January 2027. Applications are open.</p>")));
    expect(p.args.p_changes).toHaveLength(1);
    expect(p.args.p_changes[0]).toMatchObject({ fact_key: "deadline", kind: "deadline_changed", old_value: "2026-12-01", new_value: "2027-01-15", materiality: "material", affected_fact_keys: ["deadline"] });
    expect(p.summary.deadlineFound).toBe(false);
  });

  test("a verified fact that changes is marked as impacting verification; an unverified one is not", () => {
    const c = ctx({ strictVerified: true, verifiedFactKeys: ["deadline"], lastKnownGoodSnapshotId: 7, previousFacts: [{ key: "deadline", value: "2026-12-01", fingerprint: "x".repeat(64) }] });
    const p = rec(planRecheck(target, c, ok("<p>Application deadline: 15 January 2027.</p>")));
    expect(p.summary.changes[0]!.verificationImpact).toEqual(["deadline"]);
  });

  test("a standalone official suspension raises a status-only mismatch despite an unchanged deadline", () => {
    const p = rec(planRecheck(target, ctx({ strictVerified: true, verifiedFactKeys: ["status", "deadline"] }), ok(
      "<p>Application deadline: 1 December 2026.</p><p><span>Applications are suspended until further notice.</span></p>",
    )));
    expect(p.summary).toMatchObject({ available: true, deadlineFound: true, closedSeen: true });
    expect(p.args.p_facts.find((fact) => fact.key === "status")).toMatchObject({ value: "closed", method: "phrase" });
    expect(p.args.p_changes).toEqual([expect.objectContaining({ kind: "status_mismatch", affected_fact_keys: ["status"] })]);
    expect(p.summary.changes[0]?.verificationImpact).toEqual(["status"]);
  });
  test("closed wording is detected, and is a status change against an open listing", () => {
    const p = rec(planRecheck(target, ctx(), ok("<p>Application deadline: 1 December 2026. Applications are now closed.</p>")));
    expect(p.summary.closedSeen).toBe(true);
    expect(p.args.p_changes.map((c) => c.kind)).toEqual(["status_mismatch"]);
  });

  test("failures: first is degraded, third is unavailable; no facts or changes are carried", () => {
    const a = rec(planRecheck(target, ctx(), fail("timeout")));
    expect(a.args).toMatchObject({ p_available: false, p_health_state: "degraded", p_redirect_scope: "none", p_facts: [], p_changes: [] });
    const c = ctx({ health: { state: "degraded", consecutiveFailures: 2 }, lastKnownGoodSnapshotId: 7 });
    const third = rec(planRecheck(target, c, ok("", { status: 503, body: "" })));
    expect(third.args).toMatchObject({ p_available: false, p_health_state: "unavailable", p_http_status: 503 });
    for (const reason of ["dns_failure", "network_error", "timeout", "blocked_address", "too_many_redirects", "redirect_loop"] as const) expect(rec(planRecheck(target, ctx(), fail(reason))).args.p_available, reason).toBe(false);
  });

  test("a thin or error page is a failed observation, never an accepted one", () => {
    expect(rec(planRecheck(target, ctx(), ok("", { body: "<html><body>Loading...</body></html>" }))).args.p_available).toBe(false);
    expect(rec(planRecheck(target, ctx(), ok("<p>Deadline: 1 December 2026</p>", { status: 404 }))).args.p_available).toBe(false);
    expect(rec(planRecheck(target, ctx(), ok("<p>Deadline: 1 December 2026</p>", { status: 500 }))).args.p_facts).toEqual([]);
  });

  test("a recovery after an outage is 'restored' and still accepts facts", () => {
    const c = ctx({ health: { state: "unavailable", consecutiveFailures: 5 }, lastKnownGoodSnapshotId: 7 });
    const p = rec(planRecheck(target, c, ok("<p>Application deadline: 1 December 2026.</p>")));
    expect(p.args).toMatchObject({ p_health_state: "restored", p_available: true });
    expect(p.summary.expectedEvents).toEqual(["source_restored"]);
  });

  test("redirects: same-site permanent is replaced, same-site temporary is redirected, both read; cross-site is not read", () => {
    const hop = (status: number, to: string) => [{ from: target.url, to, status }];
    const perm = rec(planRecheck(target, ctx(), ok("<p>Application deadline: 1 December 2026.</p>", { finalUrl: "https://example.org/new-apply", redirects: hop(301, "https://example.org/new-apply") })));
    expect(perm.args).toMatchObject({ p_health_state: "replaced", p_redirect_scope: "same_site_permanent", p_available: true, p_final_url: "https://example.org/new-apply" });
    const temp = rec(planRecheck(target, ctx(), ok("<p>Application deadline: 1 December 2026.</p>", { finalUrl: "https://example.org/maintenance", redirects: hop(302, "https://example.org/maintenance") })));
    expect(temp.args).toMatchObject({ p_health_state: "redirected", p_redirect_scope: "same_site_temporary", p_available: true });

    const cross = rec(planRecheck(target, ctx(), ok("<p>Application deadline: 15 January 2030. Applications are now closed.</p>", { finalUrl: "https://parked.example.net/", redirects: hop(301, "https://parked.example.net/") })));
    expect(cross.args).toMatchObject({ p_health_state: "redirected", p_redirect_scope: "cross_site", p_available: false, p_facts: [], p_changes: [] });
    expect(cross.summary).toMatchObject({ factsAccepted: false, deadlineFound: false, closedSeen: false });
  });

  test("with verified provider domains, a same-site-looking redirect must still land under a verified domain", () => {
    const c = ctx({ providerDomains: ["example.org"] });
    const p = rec(planRecheck({ ...target, url: "https://apply.example.org/x" }, c, ok("<p>Deadline: 1 December 2026</p>", { finalUrl: "https://apply.example.org/y", redirects: [{ from: "https://apply.example.org/x", to: "https://apply.example.org/y", status: 302 }] })));
    expect(p.args.p_redirect_scope).toBe("same_site_temporary");
  });

  test("a page we will not read does not touch health: skip", () => {
    for (const reason of ["unsupported_content_type", "body_too_large"] as const) {
      const p = planRecheck(target, ctx({ health: { state: "healthy", consecutiveFailures: 0 } }), fail(reason, 200));
      expect(p).toMatchObject({ action: "skip", reason: "unreadable_content" });
    }
  });

  test("a cycle that is no longer live is skipped (it is expired, not rechecked)", () => {
    expect(planRecheck(target, ctx({ cycleStatus: "closed" }), ok("x"))).toMatchObject({ action: "skip", reason: "cycle_ended" });
  });

  test("ambiguous facts are recorded as ambiguity, not guessed, and are not compared", () => {
    const c = ctx({ lastKnownGoodSnapshotId: 7, previousFacts: [{ key: "deadline", value: "2026-12-01", fingerprint: "a".repeat(64) }] });
    const p = rec(planRecheck(target, c, ok("<p>Round 1 deadline: 1 March 2027. Round 2 deadline: 1 September 2027.</p>")));
    expect(p.args.p_structured.ambiguous).toEqual(["deadline"]);
    expect(p.args.p_changes).toEqual([]);
    expect(p.args.p_facts.find((f) => f.key === "deadline")).toBeUndefined();
  });

  test("the planner never produces a verification, evidence or canonical edit: its output is observations and changes only", () => {
    const p = rec(planRecheck(target, ctx(), ok("<p>Application deadline: 9 January 2027.</p>")));
    expect(Object.keys(p.args).sort()).toEqual(["p_available", "p_changes", "p_content_hash", "p_cycle_id", "p_extractor_version", "p_facts", "p_final_url", "p_health_state", "p_http_status", "p_normalized_url", "p_redirect_scope", "p_structured", "p_url"]);
  });
});

test.describe("recheckSource end to end with a fake database and fetcher", () => {
  const db = (rpcs: Record<string, (args: Record<string, unknown>) => unknown>, calls: Array<[string, Record<string, unknown>]>) =>
    ({
      rpc: async (name: string, args: Record<string, unknown>) => {
        calls.push([name, args]);
        const f = rpcs[name];
        return f ? { data: f(args), error: null } : { data: null, error: { message: `no rpc ${name}` } };
      },
    }) as unknown as SupabaseClient;

  test("context -> fetch -> one atomic record call; nothing else is written", async () => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const fetched: string[] = [];
    const d = db({ source_recheck_context: () => ctx(), source_record_recheck: () => ({ contentChanged: true, events: ["material_change"], sourceId: 1, snapshotId: 2 }) }, calls);
    const out = await recheckSource(d, target, { fetcher: async (u) => (fetched.push(u), ok("<p>Application deadline: 1 December 2026. Applications are open.</p>")) });
    expect(fetched).toEqual(["https://example.org/apply"]);
    expect(calls.map((c) => c[0])).toEqual(["source_recheck_context", "source_record_recheck"]);
    expect(out).toMatchObject({ skipped: null, available: true, deadlineFound: true, changed: true, healthState: "healthy", events: ["material_change"] });
  });

  test("an unauthoritative or unsafe URL is never fetched", async () => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    let fetches = 0;
    const fetcher = async () => (fetches++, ok("x"));
    const pinned = db({ source_recheck_context: () => ctx({ providerDomains: ["example.org"] }) }, calls);
    expect((await recheckSource(pinned, { ...target, url: "https://evil.org/apply" }, { fetcher })).skipped).toBe("not_authoritative");
    const plain = db({ source_recheck_context: () => ctx() }, calls);
    expect((await recheckSource(plain, { ...target, url: "http://example.org/apply" }, { fetcher })).skipped).toBe("not_authoritative");
    expect((await recheckSource(plain, { ...target, url: "https://169.254.169.254/latest" }, { fetcher })).skipped).toBe("not_authoritative");
    expect((await recheckSource(plain, { ...target, url: "not a url" }, { fetcher })).skipped).toBe("unsafe_url");
    expect(fetches).toBe(0);
    expect(calls.every(([n]) => n === "source_recheck_context")).toBe(true);
  });

  test("a cycle that ended is not fetched; a database error is surfaced, not swallowed", async () => {
    const calls: Array<[string, Record<string, unknown>]> = [];
    let fetches = 0;
    const ended = db({ source_recheck_context: () => ctx({ cycleStatus: "expired" }) }, calls);
    expect((await recheckSource(ended, target, { fetcher: async () => (fetches++, ok("x")) })).skipped).toBe("cycle_ended");
    expect(fetches).toBe(0);
    const broken = db({ source_recheck_context: () => ctx() }, calls); // no record rpc registered
    await expect(recheckSource(broken, target, { fetcher: async () => ok("<p>Application deadline: 1 December 2026.</p>") })).rejects.toThrow(/recheck record failed/);
  });
});
