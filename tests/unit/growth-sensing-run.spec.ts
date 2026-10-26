import { expect, test } from "@playwright/test";
import { runSense } from "../../src/lib/growth/sensing";
import { scoreAndStore } from "../../src/lib/growth/scoring";
import type { GrowthRpc } from "../../src/lib/growth/db";

const w = { from: "2026-03-09", to: "2026-03-09" };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Args = Record<string, any>;

function fake(available: Record<string, boolean>) {
  const calls: Array<{ fn: string; args: Args }> = [];
  const signals = new Map<string, string>();
  const rpc: GrowthRpc = async (fn, rawArgs) => {
    const args = rawArgs as Args;
    calls.push({ fn, args });
    const ok = (data: unknown) => ({ data, error: null });
    switch (fn) {
      case "growth_sense_available": return ok(available);
      case "growth_sense_search_terms":
        return ok([
          { term: "chevening deadline", searchers: 9, searches: 14, zeroResultSearchers: 6, zeroResultSearches: 7 },
          { term: "rare thing", searchers: 4, searches: 4, zeroResultSearchers: 0, zeroResultSearches: 0 },
        ]);
      case "growth_sense_events": return ok([{ name: "search", country: "NG", visitors: 12, sessions: 12, events: 20 }, { name: "tiny", country: "NG", visitors: 2, sessions: 2, events: 2 }]);
      case "growth_sense_pages": return ok([]);
      case "growth_sense_referrals": return ok([]);
      case "growth_sense_learning": return ok(null);
      case "growth_sense_referrers": return ok([]);
      case "growth_sense_user_state": return ok({ savedByOpportunity: [{ opportunityId: "chevening-2026", users: 8 }], applicationsByStatus: [], applicationsByOpportunity: [], usersWithReminders: null });
      case "growth_api_record_signal": {
        const key = String(args.p.signal_key);
        const created = !signals.has(key);
        if (created) signals.set(key, `sig-${signals.size + 1}`);
        return ok({ signalId: signals.get(key), created });
      }
      case "growth_api_upsert_demand_object": return ok({ demandObjectId: `do-${String(args.p.dedupe_key).length}`, created: true });
      case "growth_api_record_observation": return ok({ observationId: "ob", created: true });
      default: return ok({});
    }
  };
  return { rpc, calls };
}

test.describe("growth M19: sensing run", () => {
  test("records only k-safe signals, derives demand objects, and lists sources it could not read", async () => {
    const f = fake({ analytics_events: true, user_state: true, referrals: false, learner_evidence: false, growth_search_terms: true });
    const r = await runSense(f.rpc, w, "run-1");
    const recorded = f.calls.filter((c) => c.fn === "growth_api_record_signal").map((c) => c.args.p);
    expect(recorded.every((p) => p.user_derived === true && p.distinct_users >= 5)).toBe(true);
    expect(recorded.map((p) => `${p.kind}:${p.dims.term ?? p.dims.name ?? p.dims.opportunity_id}`).sort()).toEqual([
      "event_count:search", "saved_opportunity:chevening-2026", "search_volume:chevening deadline", "search_zero_result:chevening deadline",
    ]);
    expect(r.skippedSources.sort()).toEqual(["learner_evidence", "referrals"]);
    expect(r.recorded).toBe(4);
    expect(r.demandObjects).toBe(3); // two search signals + one saved opportunity
    const obs = f.calls.filter((c) => c.fn === "growth_api_record_observation").map((c) => c.args.p);
    expect(obs.map((o) => o.metric).sort()).toEqual(["saves", "searches", "zero_results"]);
    expect(obs.every((o) => typeof o.signal_id === "string")).toBe(true); // every observation links to the signal that evidences it
    // the upstream functions are never asked for per-user data: no user ids are passed anywhere
    expect(JSON.stringify(f.calls)).not.toMatch(/user_id|email/);
  });

  test("re-running the same window uses identical idempotency keys and creates nothing new", async () => {
    const f = fake({ analytics_events: true, user_state: true, referrals: true, learner_evidence: false, growth_search_terms: true });
    await runSense(f.rpc, w);
    const keys1 = f.calls.filter((c) => c.fn.startsWith("growth_api_")).map((c) => `${c.fn}:${c.args.p_key}`);
    f.calls.length = 0;
    const r2 = await runSense(f.rpc, w);
    const keys2 = f.calls.filter((c) => c.fn.startsWith("growth_api_")).map((c) => `${c.fn}:${c.args.p_key}`);
    expect(keys2).toEqual(keys1);
    expect(r2.recorded).toBe(0);
    expect(r2.alreadyKnown).toBeGreaterThan(0);
  });

  test("missing data sources are never turned into zero-valued signals", async () => {
    const f = fake({ analytics_events: false, user_state: false, referrals: false, learner_evidence: false, growth_search_terms: false });
    const r = await runSense(f.rpc, w);
    expect(r.recorded + r.alreadyKnown + r.suppressed).toBe(0);
    expect(r.skippedSources.sort()).toEqual(["analytics_events", "growth_search_terms", "learner_evidence", "referrals", "user_state"]);
    expect(f.calls.some((c) => c.fn === "growth_api_record_signal")).toBe(false);
  });
});

test.describe("growth: scoring run", () => {
  test("scores from stored observations, persists with a content-derived key, and reports unknown when there is nothing to score", async () => {
    const calls: Array<{ fn: string; args: Args }> = [];
    const rows = [{ id: "o1", metric: "searches", value: 14, distinctUsers: 9, observedOn: "2026-03-09", source: "internal.search_terms" }];
    const mk = (data: unknown): GrowthRpc => async (fn, args) => {
      calls.push({ fn, args });
      return { data: fn === "growth_api_list_observations" ? data : {}, error: null };
    };
    const a = await scoreAndStore(mk(rows), "do-1", "2026-03-10");
    expect(a.status).toBe("scored");
    const set = calls.find((c) => c.fn === "growth_api_set_score")!;
    expect(set.args.p.score).toBe(set.args.p.breakdown.total);
    expect(set.args.p.breakdown.terms.every((t: { observation_ids: string[] }) => t.observation_ids.every((id) => id === "o1"))).toBe(true);
    const key1 = set.args.p_key;
    calls.length = 0;
    await scoreAndStore(mk(rows), "do-1", "2026-03-10");
    expect(calls.find((c) => c.fn === "growth_api_set_score")!.args.p_key).toBe(key1);
    calls.length = 0;
    const none = await scoreAndStore(mk([]), "do-2", "2026-03-10");
    expect(none).toEqual({ status: "unknown", reason: "no_observations_in_window" });
    expect(calls.some((c) => c.fn === "growth_api_set_score")).toBe(false);
  });
});
