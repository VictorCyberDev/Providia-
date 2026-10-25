import { expect, test } from "@playwright/test";
import { detectChanges, INVALIDATION_RULES } from "../../src/domain/sources/change";
import { fingerprintFact } from "../../src/domain/sources/facts";
import { classifyRedirect, isCitable, nextHealth, UNAVAILABLE_AFTER } from "../../src/domain/sources/health";
import { OBSERVED_FACT_KEYS, type FactSet, type HealthState, type ObservedFactKey } from "../../src/domain/sources/types";
import { hostUnderDomain, sameSite } from "../../src/domain/sources/url";

const set = (vals: Partial<Record<ObservedFactKey, string>>, ambiguous: ObservedFactKey[] = []): FactSet => ({
  facts: Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, { key: k, value: v, fingerprint: fingerprintFact(k as ObservedFactKey, v!), evidence: { method: "phrase", snippet: "" } }])) as FactSet["facts"],
  ambiguous,
});

test.describe("change detector", () => {
  test("identical observations: no change, not meaningful", () => {
    const a = set({ deadline: "2026-10-15", status: "open", application_url: "https://a.org/x" });
    const r = detectChanges({ previous: a, current: set({ deadline: "2026-10-15", status: "open", application_url: "https://a.org/x" }) });
    expect(r.changes).toEqual([]);
    expect(r.meaningful).toBe(false);
    expect(r.reviewFactKeys).toEqual([]);
  });

  test("FACT-LEVEL: a deadline change reviews the deadline and nothing else", () => {
    const r = detectChanges({
      previous: set({ deadline: "2026-10-15", status: "open", opens_on: "2026-03-01", application_url: "https://a.org/x" }),
      current: set({ deadline: "2026-11-15", status: "open", opens_on: "2026-03-01", application_url: "https://a.org/x" }),
    });
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ kind: "deadline_changed", factKey: "deadline", changeType: "deadline", materiality: "material", oldValue: "2026-10-15", newValue: "2026-11-15", affectedFactKeys: ["deadline"] });
    expect(r.reviewFactKeys).toEqual(["deadline"]);
    expect(r.meaningful).toBe(true);
  });

  test("each change kind names only its own fact", () => {
    for (const [kind, rule] of Object.entries(INVALIDATION_RULES)) {
      expect(rule.affects.length, kind).toBeLessThanOrEqual(1);
      if (kind !== "fact_unobserved") expect(rule.affects, kind).toHaveLength(1);
    }
    const cases: Array<[Partial<Record<ObservedFactKey, string>>, Partial<Record<ObservedFactKey, string>>, string, ObservedFactKey]> = [
      [{ opens_on: "2026-03-01" }, { opens_on: "2026-04-01" }, "opens_on_changed", "opens_on"],
      [{ status: "open" }, { status: "closed" }, "closed", "status"],
      [{ status: "closed" }, { status: "open" }, "reopened", "status"],
      [{ application_url: "https://a.org/x" }, { application_url: "https://a.org/y" }, "application_url_changed", "application_url"],
      [{ application_url: "https://a.org/x" }, {}, "application_url_removed", "application_url"],
    ];
    for (const [prev, cur, kind, key] of cases) {
      const r = detectChanges({ previous: set(prev), current: set(cur) });
      expect(r.changes.map((c) => c.kind), kind).toEqual([kind]);
      expect(r.reviewFactKeys, kind).toEqual([key]);
    }
  });

  test("closed and reopened are typed so the change ledger can tell them apart", () => {
    expect(detectChanges({ previous: set({ status: "open" }), current: set({ status: "closed" }) }).changes[0]).toMatchObject({ changeType: "closed", materiality: "material" });
    expect(detectChanges({ previous: set({ status: "closed" }), current: set({ status: "open" }) }).changes[0]).toMatchObject({ changeType: "opened", materiality: "material" });
  });

  test("a fact that is no longer stated is minor, reviews nothing and is not a value change", () => {
    const r = detectChanges({ previous: set({ deadline: "2026-10-15", status: "open" }), current: set({ status: "open" }) });
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ kind: "fact_unobserved", materiality: "minor", affectedFactKeys: [], verificationImpact: [] });
    expect(r.reviewFactKeys).toEqual([]);
    expect(r.meaningful).toBe(false);
  });

  test("ambiguity is not a change", () => {
    const r = detectChanges({ previous: set({ deadline: "2026-10-15" }), current: set({}, ["deadline"]) });
    expect(r.changes).toEqual([]);
    // and once it is stated once again, a different value is compared with the canonical value
    const back = detectChanges({ previous: set({}, ["deadline"]), current: set({ deadline: "2026-12-01" }), canonical: { deadline: "2026-10-15" } });
    expect(back.changes.map((c) => c.kind)).toEqual(["deadline_mismatch"]);
  });

  test("first observation is compared with what Providia states, and only where Providia states something", () => {
    const mismatch = detectChanges({ previous: null, current: set({ deadline: "2026-11-01", opens_on: "2026-03-01", status: "closed", application_url: "https://a.org/new" }), canonical: { deadline: "2026-10-15", opens_on: "2026-03-01", status: "open", application_url: "https://a.org/old" } });
    expect(mismatch.changes.map((c) => c.kind).sort()).toEqual(["application_url_mismatch", "deadline_mismatch", "status_mismatch"]);
    expect(mismatch.reviewFactKeys).toEqual(["status", "deadline", "application_url"].sort((a, b) => OBSERVED_FACT_KEYS.indexOf(a as ObservedFactKey) - OBSERVED_FACT_KEYS.indexOf(b as ObservedFactKey)));
    // agreement, unknown canonical, and "source says open while we say open" are all silent
    expect(detectChanges({ previous: null, current: set({ deadline: "2026-10-15", status: "open", application_url: "https://a.org/x/" }), canonical: { deadline: "2026-10-15", status: "open", application_url: "https://a.org/x" } }).changes).toEqual([]);
    expect(detectChanges({ previous: null, current: set({ deadline: "2026-10-15" }), canonical: { deadline: null } }).changes).toEqual([]);
    expect(detectChanges({ previous: null, current: set({ deadline: "2026-10-15" }), canonical: {} }).changes).toEqual([]);
    expect(detectChanges({ previous: null, current: set({ status: "open" }), canonical: { status: "closed" } }).changes, "an 'open' phrase never overrides a closed listing").toEqual([]);
  });

  test("the canonical comparison happens once: later observations compare with the previous observation instead", () => {
    const canonical = { deadline: "2026-10-15" };
    const first = detectChanges({ previous: null, current: set({ deadline: "2026-11-01" }), canonical });
    expect(first.changes.map((c) => c.kind)).toEqual(["deadline_mismatch"]);
    const second = detectChanges({ previous: set({ deadline: "2026-11-01" }), current: set({ deadline: "2026-11-01" }), canonical });
    expect(second.changes).toEqual([]);
  });

  test("verification impact lists only verified facts the change contradicts", () => {
    const prev = set({ deadline: "2026-10-15", application_url: "https://a.org/x" });
    const cur = set({ deadline: "2026-11-15", application_url: "https://a.org/y" });
    const verified = detectChanges({ previous: prev, current: cur, verifiedFactKeys: ["status", "deadline", "funding"] });
    expect(verified.changes.find((c) => c.kind === "deadline_changed")?.verificationImpact).toEqual(["deadline"]);
    expect(verified.changes.find((c) => c.kind === "application_url_changed")?.verificationImpact).toEqual([]);
    const none = detectChanges({ previous: prev, current: cur });
    expect(none.changes.every((c) => c.verificationImpact.length === 0)).toBe(true);
  });
});

test.describe("source health state machine", () => {
  const obs = (o: Partial<Parameters<typeof nextHealth>[1]> = {}) => ({ available: true, redirect: "none" as const, failuresBefore: 0, ...o });

  test("one blip is degraded, three consecutive failures are unavailable, and each event fires once", () => {
    expect(UNAVAILABLE_AFTER).toBe(3);
    const a = nextHealth("healthy", obs({ available: false }));
    expect(a).toMatchObject({ next: "degraded", consecutiveFailures: 1, events: ["degraded"], factsAccepted: false, m3Status: null, advanceLastKnownGood: false });
    const b = nextHealth("degraded", obs({ available: false, failuresBefore: 1 }));
    expect(b).toMatchObject({ next: "degraded", consecutiveFailures: 2, events: [] });
    const c = nextHealth("degraded", obs({ available: false, failuresBefore: 2 }));
    expect(c).toMatchObject({ next: "unavailable", consecutiveFailures: 3, events: ["source_unavailable"], m3Status: "unavailable" });
    const d = nextHealth("unavailable", obs({ available: false, failuresBefore: 3 }));
    expect(d).toMatchObject({ next: "unavailable", consecutiveFailures: 4, events: [] });
  });

  test("a failing source never accepts facts or moves the last-known-good", () => {
    for (const was of ["healthy", "degraded", "unavailable", "restored", "redirected", "replaced"] as HealthState[]) {
      const t = nextHealth(was, obs({ available: false, failuresBefore: 5 }));
      expect(t.factsAccepted, was).toBe(false);
      expect(t.advanceLastKnownGood, was).toBe(false);
    }
  });

  test("recovery: unavailable -> restored (event) -> healthy; a degraded blip recovers quietly", () => {
    const r = nextHealth("unavailable", obs({ failuresBefore: 4 }));
    expect(r).toMatchObject({ next: "restored", consecutiveFailures: 0, events: ["source_restored"], factsAccepted: true, m3Status: "active", advanceLastKnownGood: true });
    expect(nextHealth("restored", obs())).toMatchObject({ next: "healthy", events: [] });
    expect(nextHealth("degraded", obs({ failuresBefore: 2 }))).toMatchObject({ next: "healthy", events: [], consecutiveFailures: 0 });
    expect(nextHealth(null, obs())).toMatchObject({ next: "healthy", events: [] });
  });

  test("redirects: cross-site is never read; same-site permanent is replaced; same-site temporary is redirected", () => {
    const cross = nextHealth("healthy", obs({ available: false, redirect: "cross_site" }));
    expect(cross).toMatchObject({ next: "redirected", factsAccepted: false, advanceLastKnownGood: false, m3Status: "redirected", events: ["redirected"] });
    const perm = nextHealth("healthy", obs({ redirect: "same_site_permanent" }));
    expect(perm).toMatchObject({ next: "replaced", factsAccepted: true, events: ["replaced"], m3Status: "active" });
    const temp = nextHealth("healthy", obs({ redirect: "same_site_temporary" }));
    expect(temp).toMatchObject({ next: "redirected", factsAccepted: true, events: ["redirected"] });
    expect(nextHealth("redirected", obs({ redirect: "same_site_temporary" })).events).toEqual([]);
    expect(nextHealth("replaced", obs()).next).toBe("healthy");
  });

  test("a cycle that is no longer live is expired once and keeps whatever it had", () => {
    expect(nextHealth("healthy", obs({ cycleEnded: true }))).toMatchObject({ next: "expired", events: ["expired"], factsAccepted: false, m3Status: null, advanceLastKnownGood: false });
    expect(nextHealth("expired", obs({ cycleEnded: true })).events).toEqual([]);
    expect(nextHealth("expired", obs())).toMatchObject({ next: "restored", events: ["source_restored"] });
  });

  test("redirect classification", () => {
    const hops = (...s: number[]) => s.map((status) => ({ status }));
    expect(classifyRedirect("https://a.org/x", "https://a.org/x", [], sameSite, true)).toBe("none");
    expect(classifyRedirect("https://a.org/x", "https://www.a.org/x", hops(301), sameSite, false)).toBe("same_site_permanent");
    expect(classifyRedirect("https://a.org/x", "https://a.org/y", hops(302), sameSite, false)).toBe("same_site_temporary");
    expect(classifyRedirect("https://a.org/x", "https://a.org/y", hops(301, 302), sameSite, false)).toBe("same_site_temporary");
    expect(classifyRedirect("https://a.org/x", "https://a.org/y", hops(308, 301), sameSite, false)).toBe("same_site_permanent");
    expect(classifyRedirect("https://a.org/x", "https://b.org/x", hops(301), sameSite, false)).toBe("cross_site");
    expect(classifyRedirect("https://a.org/x", "https://sub.a.org/x", hops(301), sameSite, false), "a subdomain is a different site").toBe("cross_site");
    expect(classifyRedirect("https://a.org/x", "https://a.org/x", hops(301), sameSite, true), "a redirect that returns to the same page is no redirect").toBe("none");
  });

  test("citability", () => {
    expect(isCitable("healthy")).toBe(true);
    expect(isCitable("unavailable")).toBe(false);
    expect(isCitable("expired")).toBe(false);
  });

  test("domain helpers", () => {
    expect(hostUnderDomain("apply.example.org", "example.org")).toBe(true);
    expect(hostUnderDomain("www.example.org", "example.org")).toBe(true);
    expect(hostUnderDomain("example.org", "example.org")).toBe(true);
    expect(hostUnderDomain("badexample.org", "example.org")).toBe(false);
    expect(hostUnderDomain("example.org.evil.com", "example.org")).toBe(false);
    expect(hostUnderDomain("", "example.org")).toBe(false);
  });
});
