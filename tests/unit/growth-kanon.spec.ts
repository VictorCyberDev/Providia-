import { expect, test } from "@playwright/test";
import { K_MIN, meetsK, suppressSmallCells } from "../../src/domain/growth/kanon";
import {
  signalsFromEvents, signalsFromLearning, signalsFromPages, signalsFromReferrals, signalsFromReferrers, signalsFromSearchTerms, signalsFromUserState,
} from "../../src/lib/growth/sensing";

const w = { from: "2026-03-09", to: "2026-03-09" };

test.describe("growth: k-anonymity (never fewer than 5 distinct users)", () => {
  test("K_MIN is 5 and matches the SQL constant", async () => {
    expect(K_MIN).toBe(5);
    const fs = await import("node:fs");
    const sql = fs.readFileSync("supabase/migrations/0068_growth_sensing.sql", "utf8");
    expect(sql).toMatch(/growth_k_min\(\) returns int language sql immutable as \$\$ select 5 \$\$/);
  });

  test("meetsK: boundary and unknown", () => {
    expect(meetsK(4)).toBe(false);
    expect(meetsK(5)).toBe(true);
    expect(meetsK(null)).toBe(false);
    expect(meetsK(undefined)).toBe(false);
    expect(meetsK(Number.NaN)).toBe(false);
  });

  test("suppressSmallCells drops small and unknown counts", () => {
    const rows = [{ n: 4 }, { n: 5 }, { n: null }, { n: 100 }];
    expect(suppressSmallCells(rows, (r) => r.n)).toEqual([{ n: 5 }, { n: 100 }]);
  });

  test("search terms: volume needs 5 searchers AND the zero-result sub-count needs 5 on its own", () => {
    const sig = signalsFromSearchTerms(
      [
        { term: "Chevening Deadline", searchers: 9, searches: 14, zeroResultSearchers: 5, zeroResultSearches: 6 },
        { term: "daad stipend", searchers: 8, searches: 9, zeroResultSearchers: 3, zeroResultSearches: 3 },
        { term: "tiny", searchers: 4, searches: 4, zeroResultSearchers: 4, zeroResultSearches: 4 },
      ],
      w,
    );
    expect(sig.map((s) => `${s.kind}:${s.dims.term}`).sort()).toEqual(["search_volume:chevening deadline", "search_volume:daad stipend", "search_zero_result:chevening deadline"]);
    for (const s of sig) {
      expect(s.user_derived).toBe(true);
      expect(s.distinct_users!).toBeGreaterThanOrEqual(5);
    }
  });

  test("events, pages, referrers, referrals and learning all drop cells under 5", () => {
    expect(signalsFromEvents([{ name: "search", country: "NG", visitors: 4, sessions: 4, events: 9 }, { name: "save_scholarship", country: "NG", visitors: 5, sessions: 5, events: 7 }], w)).toHaveLength(1);
    expect(signalsFromPages([{ path: "/a", country: "NG", visitors: 4, views: 20 }, { path: "/b", country: "GH", visitors: 6, views: 8 }], w).map((s) => s.dims.path)).toEqual(["/b"]);
    expect(signalsFromReferrers([{ referrer: "google.com", utmSource: "", utmCampaign: "", visitors: 3, views: 3 }], w)).toEqual([]);
    expect(signalsFromReferrals([{ day: "2026-03-09", channel: "whatsapp", status: "confirmed", referrals: 9, distinctReferrers: 4 }], w)).toEqual([]);
    expect(signalsFromLearning([{ school: "ai", kind: "assessment_passed", learners: 2, records: 9 }], w)).toEqual([]);
    expect(signalsFromLearning(null, w)).toEqual([]);
  });

  test("user_state aggregates: small cells dropped, nothing per-user is carried", () => {
    const sig = signalsFromUserState(
      {
        savedByOpportunity: [{ opportunityId: "opp-a", users: 7 }, { opportunityId: "opp-b", users: 3 }],
        applicationsByStatus: [{ status: "submitted", users: 5, applications: 6 }, { status: "decision", users: 2, applications: 2 }],
        applicationsByOpportunity: [],
        usersWithReminders: 4,
      },
      w,
    );
    expect(sig.map((s) => s.kind).sort()).toEqual(["application_status", "saved_opportunity"]);
    expect(JSON.stringify(sig)).not.toMatch(/user_id|email/);
  });

  test("event names that are not simple identifiers are not emitted", () => {
    expect(signalsFromEvents([{ name: "Bad Name!", country: "NG", visitors: 50, sessions: 50, events: 50 }], w)).toEqual([]);
  });
});
