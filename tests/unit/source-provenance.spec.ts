import { expect, test } from "@playwright/test";
import { explainProvenance, type ProvenanceInput, type ProvSource } from "../../src/domain/sources/provenance";

const src = (over: Partial<ProvSource> = {}): ProvSource => ({ id: 1, url: "https://example.org/apply", sourceType: "official_owner", tier: 1, isOfficial: true, status: "active", lastCheckedAt: "2026-10-24T10:00:00Z", lastAvailableAt: "2026-10-24T10:00:00Z", health: { state: "healthy", consecutiveFailures: 0, staleSince: null, lastKnownGoodAt: "2026-10-24T10:00:00Z", lastSuccessAt: "2026-10-24T10:00:00Z" }, ...over });
const base = (over: Partial<ProvenanceInput> = {}): ProvenanceInput => ({
  cycleId: "cycle:t-1",
  canonical: { deadline: "2026-12-01", status: "open" },
  sources: [src()],
  evidence: [],
  observed: [],
  changes: [],
  flags: [],
  editorial: { editorialState: "discovered", strictVerified: false, verifiedFactKeys: [] },
  ...over,
});
const fact = (p: ReturnType<typeof explainProvenance>, k: string) => p.facts.find((f) => f.factKey === k)!;

test.describe("provenance explainer", () => {
  test("a fact with a value but no evidence says so: stated, not evidenced, unknown state", () => {
    const f = fact(explainProvenance(base()), "deadline");
    expect(f.value).toBe("2026-12-01");
    expect(f.state).toBe("unknown");
    expect(f.sources).toEqual([]);
    expect(f.lastChecked).toBeNull();
    expect(f.stale).toBe(false);
    expect(f.explanation.join(" ")).toContain("no reviewed evidence");
  });

  test("an observed-only fact is shown as observed, never as verified", () => {
    const f = fact(explainProvenance(base({ observed: [{ snapshotId: 10, sourceId: 1, factKey: "deadline", value: "2026-12-01", snippet: "Deadline: 1 December 2026", fetchedAt: "2026-10-24T10:00:00Z" }] })), "deadline");
    expect(f.state).toBe("observed_only");
    expect(f.sources).toMatchObject([{ role: "observed", sourceId: 1, snapshotId: 10, statedValue: "2026-12-01", agreesWithCanonical: true, health: "healthy", isOfficial: true, tier: 1 }]);
    expect(f.lastChecked).toBe("2026-10-24T10:00:00Z");
    expect(f.explanation.join(" ")).toContain("Not verified");
  });

  test("verified needs the strict basis AND verified evidence; reviewed evidence alone is reviewed_unverified", () => {
    const ev = { id: 5, factKey: "deadline", value: "2026-12-01", sourceId: 1, snapshotId: 10, evidenceStatus: "supported", reviewState: "verified", verifiedAt: "2026-10-20T00:00:00Z", createdAt: "2026-10-20T00:00:00Z" };
    expect(fact(explainProvenance(base({ evidence: [ev], editorial: { editorialState: "verified", strictVerified: true, verifiedFactKeys: ["deadline"] } })), "deadline").state).toBe("verified");
    expect(fact(explainProvenance(base({ evidence: [ev] })), "deadline").state, "evidence without strict verification").toBe("reviewed_unverified");
    expect(fact(explainProvenance(base({ evidence: [ev], editorial: { editorialState: "verified", strictVerified: true, verifiedFactKeys: ["status"] } })), "deadline").state, "strict verification that does not cover this fact").toBe("reviewed_unverified");
  });

  test("an open review flag outranks everything: the fact is under review", () => {
    const ev = { id: 5, factKey: "deadline", value: "2026-12-01", sourceId: 1, snapshotId: 10, evidenceStatus: "supported", reviewState: "verified", verifiedAt: "2026-10-20T00:00:00Z", createdAt: "2026-10-20T00:00:00Z" };
    const p = explainProvenance(base({ evidence: [ev], editorial: { editorialState: "verified", strictVerified: true, verifiedFactKeys: ["deadline", "status"] }, flags: [{ id: 1, factKey: "deadline", state: "open", reason: "Deadline on the page changed", raisedAt: "2026-10-24T11:00:00Z", changeEventId: 3 }] }));
    expect(fact(p, "deadline").state).toBe("needs_review");
    expect(fact(p, "deadline").openFlags).toHaveLength(1);
    expect(fact(p, "status").state, "other facts are not dragged along").not.toBe("needs_review");
    const cleared = explainProvenance(base({ flags: [{ id: 1, factKey: "deadline", state: "cleared", reason: "r", raisedAt: "2026-10-24T11:00:00Z", changeEventId: null }] }));
    expect(fact(cleared, "deadline").state).not.toBe("needs_review");
  });

  test("conflicting evidence is reported as conflicting", () => {
    const f = fact(explainProvenance(base({ evidence: [{ id: 6, factKey: "deadline", value: "2026-11-01", sourceId: 1, snapshotId: 11, evidenceStatus: "conflicting", reviewState: "reviewed", verifiedAt: null, createdAt: "2026-10-21T00:00:00Z" }] })), "deadline");
    expect(f.state).toBe("conflicting");
  });

  test("superseded evidence does not speak: the correction does", () => {
    const old = { id: 7, factKey: "deadline", value: "2026-11-01", sourceId: 1, snapshotId: 10, evidenceStatus: "supported", reviewState: "reviewed", verifiedAt: null, createdAt: "2026-10-01T00:00:00Z", supersededBy: 8 };
    const fix = { id: 8, factKey: "deadline", value: "2026-12-01", sourceId: 1, snapshotId: 12, evidenceStatus: "supported", reviewState: "reviewed", verifiedAt: null, createdAt: "2026-10-22T00:00:00Z" };
    const f = fact(explainProvenance(base({ evidence: [old, fix] })), "deadline");
    expect(f.sources).toHaveLength(1);
    expect(f.sources[0]).toMatchObject({ snapshotId: 12, statedValue: "2026-12-01", agreesWithCanonical: true });
  });

  test("changes: the last material change is reported with old and new values; minor ones are not", () => {
    const f = fact(explainProvenance(base({ changes: [
      { id: 2, factKey: "deadline", sourceId: 1, changeType: "deadline", materiality: "material", detectedAt: "2026-10-23T09:00:00Z", oldValue: "2026-11-01", newValue: "2026-12-01" },
      { id: 3, factKey: "deadline", sourceId: 1, changeType: "other", materiality: "minor", detectedAt: "2026-10-24T09:00:00Z", oldValue: null, newValue: null },
    ] })), "deadline");
    expect(f.changed).toEqual({ changed: true, lastChangeAt: "2026-10-23T09:00:00Z", lastChangeType: "deadline", oldValue: "2026-11-01", newValue: "2026-12-01" });
    expect(fact(explainProvenance(base()), "deadline").changed.changed).toBe(false);
  });

  test("source health: unavailable sources make the fact stale and say the last good copy is kept", () => {
    const down = src({ status: "unavailable", health: { state: "unavailable", consecutiveFailures: 4, staleSince: "2026-10-20T00:00:00Z", lastKnownGoodAt: "2026-10-19T10:00:00Z", lastSuccessAt: "2026-10-19T10:00:00Z" } });
    const p = explainProvenance(base({ sources: [down], observed: [{ snapshotId: 10, sourceId: 1, factKey: "deadline", value: "2026-12-01", snippet: null, fetchedAt: "2026-10-19T10:00:00Z" }] }));
    const f = fact(p, "deadline");
    expect(f.sourceHealth).toBe("unavailable");
    expect(f.stale).toBe(true);
    expect(f.value, "the canonical value is never erased by an outage").toBe("2026-12-01");
    expect(f.sources[0]!.statedValue, "neither is the last-known-good observation").toBe("2026-12-01");
    expect(f.explanation.join(" ")).toContain("currently unavailable");
  });

  test("with several sources the worst health is reported, and one healthy source keeps the fact from being stale", () => {
    const p = explainProvenance(base({
      sources: [src(), src({ id: 2, url: "https://other.org/news", tier: 3, isOfficial: false, health: { state: "unavailable", consecutiveFailures: 3, staleSince: "2026-10-20T00:00:00Z", lastKnownGoodAt: null, lastSuccessAt: null } })],
      observed: [
        { snapshotId: 10, sourceId: 1, factKey: "deadline", value: "2026-12-01", snippet: null, fetchedAt: "2026-10-24T10:00:00Z" },
        { snapshotId: 11, sourceId: 2, factKey: "deadline", value: "2026-11-15", snippet: null, fetchedAt: "2026-10-01T10:00:00Z" },
      ],
    }));
    const f = fact(p, "deadline");
    expect(f.sources).toHaveLength(2);
    expect(f.sourceHealth).toBe("unavailable");
    expect(f.stale).toBe(false);
    expect(f.sources.find((s) => s.sourceId === 2)!.agreesWithCanonical).toBe(false);
    expect(f.explanation.join(" ")).toContain("different value");
  });

  test("an empty cycle explains nothing it does not know", () => {
    const p = explainProvenance(base({ canonical: {}, sources: [] }));
    expect(p.facts).toEqual([]);
    const unknown = explainProvenance(base({ canonical: { funding: null } }));
    expect(fact(unknown, "funding").state).toBe("unknown");
    expect(fact(unknown, "funding").explanation[0]).toContain("unknown");
  });

  test("facts come out in a stable, meaningful order", () => {
    const p = explainProvenance(base({ canonical: { destinations: ["GB"], deadline: "2026-12-01", status: "open", funding: { a: 1 } } }));
    expect(p.facts.map((f) => f.factKey)).toEqual(["status", "deadline", "funding", "destinations"]);
  });

  test("it is plain JSON data a UI can render", () => {
    const p = explainProvenance(base({ observed: [{ snapshotId: 10, sourceId: 1, factKey: "deadline", value: "2026-12-01", snippet: null, fetchedAt: "2026-10-24T10:00:00Z" }] }));
    expect(JSON.parse(JSON.stringify(p))).toEqual(p);
  });
});
