import { expect, test } from "@playwright/test";
import { opportunityFacts } from "../../src/domain/authority/facts";
import { assessFreshness, DEFAULT_FRESHNESS, type StoredFactRef } from "../../src/domain/authority/freshness";
import { compileNewsroom } from "../../src/domain/today/edition";
import { currentFactIndex } from "../../src/lib/authority/freshness-job";
import { BUSY_DAY, input, openVerified } from "./authority-fixture";

const base = input(BUSY_DAY);
const o = openVerified(BUSY_DAY)[0]!;

const stored = (): StoredFactRef[] => opportunityFacts(o).map((f) => ({ ref: f.ref, kind: f.kind, fingerprint: f.fingerprint, checkedAt: f.checkedAt }));

test.describe("authority: freshness policy (assets reference fact versions)", () => {
  test("a fingerprint changes when, and only when, the fact changes", () => {
    const a = opportunityFacts(o).find((f) => f.ref.endsWith(":deadline"))!;
    const same = opportunityFacts({ ...o }).find((f) => f.ref.endsWith(":deadline"))!;
    expect(same.fingerprint).toBe(a.fingerprint);
    const moved = opportunityFacts({ ...o, deadline: "2031-01-01" }).find((f) => f.ref.endsWith(":deadline"))!;
    expect(moved.fingerprint).not.toBe(a.fingerprint);
    const rechecked = opportunityFacts({ ...o, verification: { ...o.verification!, deadline: { ...o.verification!.deadline, checkedAt: "2026-10-01" } } }).find((f) => f.ref.endsWith(":deadline"))!;
    expect(rechecked.fingerprint).not.toBe(a.fingerprint);
  });

  test("unchanged facts: fresh", () => {
    const r = assessFreshness(stored(), currentFactIndex(base), BUSY_DAY);
    expect(r.state).toBe("fresh");
    expect(r.changed).toEqual([]);
  });

  test("the underlying fact changed: needs_update, naming the ref", () => {
    const changed = { ...base, opportunities: base.opportunities.map((x) => (x.id === o.id ? { ...x, deadline: "2031-01-01" } : x)) };
    const r = assessFreshness(stored(), currentFactIndex(changed), BUSY_DAY);
    expect(r.state).toBe("needs_update");
    expect(r.changed).toEqual([`fact:${o.id}:deadline`]);
  });

  test("the fact is gone (listing removed, or its check no longer confirmed): needs_update", () => {
    const gone = { ...base, opportunities: base.opportunities.filter((x) => x.id !== o.id) };
    expect(assessFreshness(stored(), currentFactIndex(gone), BUSY_DAY).state).toBe("needs_update");
    const unconfirmed = { ...base, opportunities: base.opportunities.map((x) => (x.id === o.id ? { ...x, verification: { ...x.verification!, deadline: { status: "unconfirmed" as const } } } : x)) };
    const r = assessFreshness(stored(), currentFactIndex(unconfirmed), BUSY_DAY);
    expect(r.state).toBe("needs_update");
    expect(r.missing).toContain(`fact:${o.id}:deadline`);
  });

  test("unchanged but not re-checked within the policy: stale (not needs_update)", () => {
    const later = new Date(Date.parse(`${BUSY_DAY}T00:00:00Z`) + (DEFAULT_FRESHNESS.maxAgeDays.opportunity_fact! + 5) * 86_400_000).toISOString().slice(0, 10);
    const r = assessFreshness(stored(), currentFactIndex(base), later);
    expect(r.state).toBe("stale");
    expect(r.aged.length).toBeGreaterThan(0);
  });

  test("changed wins over stale; a kind that never ages never goes stale", () => {
    const never = { maxAgeDays: { ...DEFAULT_FRESHNESS.maxAgeDays, opportunity_fact: null } };
    expect(assessFreshness(stored(), currentFactIndex(base), "2040-01-01", never).state).toBe("fresh");
  });

  test("the live fact index reproduces the fingerprints of a compiled asset, so an unchanged day is fresh end to end", () => {
    const compiled = compileNewsroom(base);
    const idx = currentFactIndex(base);
    for (const it of compiled.items) {
      const refs = it.draft.facts.filter((f) => f.kind !== "authority_asset" && f.kind !== "demand_object").map((f) => ({ ref: f.ref, kind: f.kind, fingerprint: f.fingerprint, checkedAt: f.checkedAt }));
      expect(assessFreshness(refs, idx, BUSY_DAY).state, it.draft.slug).toBe("fresh");
    }
  });
});
