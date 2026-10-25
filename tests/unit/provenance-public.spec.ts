import { expect, test } from "@playwright/test";
import { getOpportunities } from "../../src/data";
import {
  buildHistory,
  buildPublicProvenance,
  CHECK_WORDING,
  HEALTH_WORDING,
  PUBLIC_FACT_KEYS,
  publicHealth,
  safeHttpUrl,
  staticFacts,
  type ChangeLogRow,
  type PublicProvenance,
} from "../../src/lib/sources/public-provenance";
import { CHECK_LABEL } from "../../src/lib/trust-glossary";
import { INTERNAL, listing, network, networkInput, TODAY } from "./provenance-fixture";

const VERIFIED = /\bverif(?:y|ied|ies|ication)\b/i;
const fact = (p: PublicProvenance, key: string) => p.facts.find((f) => f.key === key)!;
const row = (over: Partial<ChangeLogRow>): ChangeLogRow => ({ entry_type: "fact_change", fact_key: "deadline", detail_type: "deadline", materiality: "material", old_value: "2026-11-01", new_value: "2026-12-01", occurred_at: "2026-10-12T09:00:00Z", ...over });

test.describe("public provenance: facts from the listing record", () => {
  test("six facts, each with value, source, check date, change and health", () => {
    const p = buildPublicProvenance({ opportunity: listing(), today: TODAY });
    expect(p.facts.map((f) => f.key)).toEqual([...PUBLIC_FACT_KEYS]);
    const d = fact(p, "deadline");
    expect(d.value).toBe("1 Dec 2026, 11:59 pm WAT");
    expect(d.source).toMatchObject({ url: "https://deltafutures.example.org/apply", tier: 1, official: true });
    expect(d.lastChecked).toBe("2026-10-17");
    expect(d.checkedLabel).toBe(CHECK_LABEL.days(3));
    expect(d.check.state).toBe("confirmed");
    expect(d.changed.changed).toBe(false);
    expect(fact(p, "status").value).toBe("Open");
    expect(fact(p, "funding").value).toBe("Full funding: Full tuition and a stipend");
    expect(fact(p, "eligibility").value).toContain("Minimum CGPA 3.5 on a 5-point scale");
    expect(fact(p, "provider").value).toBe("Delta Futures Foundation");
    expect(fact(p, "application_url").value).toBe("Official application page");
  });

  test("unconfirmed, unchecked and changed checks use the glossary-based words", () => {
    const p = buildPublicProvenance({ opportunity: listing(), today: TODAY });
    expect(fact(p, "funding").check).toMatchObject({ state: "not_confirmed", label: "Not confirmed" });
    expect(fact(p, "provider").check.label).toBe("Not confirmed");
    expect(fact(p, "provider").checkedLabel).toBe(CHECK_LABEL.unknown);
    expect(fact(p, "provider").lastChecked).toBeNull();
    const e = fact(p, "eligibility");
    expect(e.check.state).toBe("changed");
    expect(e.changed).toEqual({ changed: true, on: "2026-10-10" });
    expect(e.checkedLabel).toBe(CHECK_LABEL.days(10));
  });

  test("a fact the record does not state says 'Not confirmed' and has no source", () => {
    const o = listing({ amountText: "", funding: undefined as never, eligibility: { countries: undefined as never }, levels: [], minCgpa: undefined, provider: "" });
    const p = buildPublicProvenance({ opportunity: o, today: TODAY });
    for (const key of ["funding", "eligibility", "provider"]) {
      const f = fact(p, key);
      expect(f.value, key).toBe("Not confirmed");
      expect(f.known, key).toBe(false);
      expect(f.source, key).toBeNull();
      expect(f.check.state, key).toBe("not_confirmed");
    }
  });

  test("opening status follows the dates: closed, not open yet, open", () => {
    expect(fact(buildPublicProvenance({ opportunity: listing({ deadline: "2026-10-01" }), today: TODAY }), "status").value).toBe("Closed on 1 Oct 2026");
    expect(fact(buildPublicProvenance({ opportunity: listing({ opens: "2026-11-15" }), today: TODAY }), "status").value).toBe("Not open yet. Opens 15 Nov 2026");
    expect(fact(buildPublicProvenance({ opportunity: listing(), today: TODAY }), "status").value).toBe("Open");
  });

  test("no per-source health is claimed from the listing record alone", () => {
    const p = buildPublicProvenance({ opportunity: listing(), today: TODAY });
    expect(p.fromSourceNetwork).toBe(false);
    for (const f of p.facts) expect(f.health.state).toBe("not_recorded");
    expect(p.summary.health.label).toBe("Not recorded");
  });

  test("only http(s) links are ever produced", () => {
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("data:text/html,x")).toBeNull();
    expect(safeHttpUrl("ftp://x.org/a")).toBeNull();
    expect(safeHttpUrl("https://x.org/a")).toBe("https://x.org/a");
    const o = listing({ officialUrl: "javascript:alert(1)", verification: undefined });
    const p = buildPublicProvenance({ opportunity: o, today: TODAY });
    for (const f of p.facts) expect(f.source).toBeNull();
  });

  test("a check older than the glossary window says so", () => {
    const o = listing({ verification: { ...listing().verification!, deadline: { status: "confirmed", checkedAt: "2026-08-01", source: "https://deltafutures.example.org/apply" } } });
    expect(fact(buildPublicProvenance({ opportunity: o, today: TODAY }), "deadline").checkedLabel).toBe(CHECK_LABEL.stale);
  });
});

test.describe("public provenance: the source network overlay", () => {
  test("health is described in plain words for every health state", () => {
    expect(publicHealth("healthy")).toBe("healthy");
    expect(publicHealth("restored")).toBe("restored");
    expect(publicHealth("degraded")).toBe("retrying");
    expect(publicHealth("unavailable")).toBe("unreachable");
    expect(publicHealth("redirected")).toBe("redirected");
    expect(publicHealth("replaced")).toBe("moved");
    expect(publicHealth("expired")).toBe("not_checked_any_more");
    expect(publicHealth("unknown")).toBe("not_recorded");
    expect(publicHealth(null)).toBe("not_recorded");
    expect(HEALTH_WORDING.unreachable.label).toBe("Could not be reached recently");
    expect(HEALTH_WORDING.healthy.label).toBe("Reachable at the last check");
    expect(HEALTH_WORDING.restored.label).toBe("Restored");
  });

  test("a read-only observation is shown as read automatically and not reviewed, never as matched", () => {
    const p = buildPublicProvenance({ opportunity: listing({ verification: undefined }), today: TODAY, network: network() });
    const d = fact(p, "deadline");
    expect(d.check.state).toBe("read_automatically");
    expect(d.check.label).toBe("Read from the page, not yet reviewed");
    expect(d.lastChecked).toBe("2026-10-19");
    expect(d.checkedLabel).toBe(CHECK_LABEL.oneDay);
    expect(d.health.state).toBe("healthy");
    expect(d.source).toMatchObject({ tier: 1, official: true, url: "https://deltafutures.example.org/apply" });
    expect(p.fromSourceNetwork).toBe(true);
  });

  test("an unreachable source says so, and the summary reports the worst health", () => {
    const n = network({ sources: [{ ...networkInput().sources[0], status: "unavailable", health: { state: "unavailable", consecutiveFailures: 4, staleSince: "2026-10-15T00:00:00Z", lastKnownGoodAt: "2026-10-14T00:00:00Z", lastSuccessAt: "2026-10-14T00:00:00Z" } }] });
    const p = buildPublicProvenance({ opportunity: listing(), today: TODAY, network: n });
    expect(fact(p, "deadline").health).toMatchObject({ state: "unreachable", label: "Could not be reached recently" });
    expect(p.summary.health.state).toBe("unreachable");
  });

  test("a restored source reads as restored", () => {
    const n = network({ sources: [{ ...networkInput().sources[0], health: { state: "restored", consecutiveFailures: 0, staleSince: null, lastKnownGoodAt: "2026-10-19T00:00:00Z", lastSuccessAt: "2026-10-19T00:00:00Z" } }] });
    expect(fact(buildPublicProvenance({ opportunity: listing(), today: TODAY, network: n }), "deadline").health.label).toBe("Restored");
  });

  test("an open review flag reads as being re-checked, without its reason", () => {
    const n = network({ flags: [{ id: 9, factKey: "deadline", state: "open", reason: INTERNAL.flagReason, raisedAt: "2026-10-18T10:00:00Z", changeEventId: null }] });
    const d = fact(buildPublicProvenance({ opportunity: listing(), today: TODAY, network: n }), "deadline");
    expect(d.check.state).toBe("under_review");
    expect(JSON.stringify(d)).not.toContain("SECRET-REVIEWER-NOTE");
  });

  test("a source that states a different value never reads as matched or reviewed", () => {
    const n = network({
      evidence: [{ id: 3, factKey: "deadline", value: "2026-12-15", sourceId: 11, snapshotId: 501, evidenceStatus: "supported", reviewState: "reviewed", verifiedAt: null, createdAt: "2026-10-19T09:00:00Z" }],
    });
    expect(fact(buildPublicProvenance({ opportunity: listing(), today: TODAY, network: n }), "deadline").check.state).toBe("sources_disagree");
  });

  test("strict verification is shown with check language, not the word Verified", () => {
    const n = network({
      evidence: [{ id: 3, factKey: "deadline", value: "2026-12-01", sourceId: 11, snapshotId: 501, evidenceStatus: "supported", reviewState: "verified", verifiedAt: "2026-10-18T09:00:00Z", createdAt: "2026-10-18T09:00:00Z" }],
      editorial: { editorialState: "verified", strictVerified: true, verifiedFactKeys: ["deadline"] },
    });
    const p = buildPublicProvenance({ opportunity: listing(), today: TODAY, network: n });
    expect(fact(p, "deadline").check.state).toBe("confirmed");
    expect(JSON.stringify(p)).not.toMatch(VERIFIED);
  });

  test("a network 'unknown' never downgrades what the listing record confirmed", () => {
    const p = buildPublicProvenance({ opportunity: listing(), today: TODAY, network: network({ observed: [], sources: [], canonical: {} }) });
    expect(fact(p, "deadline").check.state).toBe("confirmed");
  });

  test("a listing the network does not know yet is not an error", () => {
    expect(buildPublicProvenance({ opportunity: listing(), today: TODAY, network: null }).fromSourceNetwork).toBe(false);
  });
});

test.describe("public provenance: wording and no internal data", () => {
  const everything = () => {
    const flagged = network({
      flags: [{ id: 9, factKey: "deadline", state: "open", reason: INTERNAL.flagReason, raisedAt: "2026-10-18T10:00:00Z", changeEventId: 77 }],
      changes: [{ id: 77, factKey: "deadline", sourceId: 11, changeType: "deadline", materiality: "material", detectedAt: "2026-10-18T09:00:00Z", oldValue: "2026-11-01", newValue: "2026-12-01" }],
    });
    const rows = [row({}), row({ entry_type: "source_event", detail_type: "source_restored", fact_key: null, occurred_at: "2026-10-14T00:00:00Z", old_value: null, new_value: { contact: INTERNAL.contact, actor: INTERNAL.actor } })];
    return [
      buildPublicProvenance({ opportunity: listing(), today: TODAY }),
      buildPublicProvenance({ opportunity: listing(), today: TODAY, network: flagged, changeRows: rows }),
      buildPublicProvenance({ opportunity: listing({ verification: undefined }), today: TODAY, network: network() }),
    ];
  };

  test("the word Verified is never a label anywhere in the output or the wording tables", () => {
    for (const p of everything()) expect(JSON.stringify(p)).not.toMatch(VERIFIED);
    expect(JSON.stringify(CHECK_WORDING)).not.toMatch(VERIFIED);
    expect(JSON.stringify(HEALTH_WORDING)).not.toMatch(VERIFIED);
  });

  test("unknown shows 'not confirmed' and nothing is defaulted to a pass", () => {
    const p = buildPublicProvenance({ opportunity: listing({ verification: undefined }), today: TODAY });
    for (const f of p.facts) {
      expect(f.check.label, f.key).toBe("Not confirmed");
      expect(f.check.state).toBe("not_confirmed");
    }
  });

  test("no flag reason, reviewer note, contact, actor, editorial state or internal id reaches the output", () => {
    const text = everything().map((p) => JSON.stringify(p)).join("\n");
    for (const leak of ["SECRET-REVIEWER-NOTE", "accepted provider correction", INTERNAL.contact, INTERNAL.actor, INTERNAL.editorial, "snapshotId", "sourceId", "evidenceId", "editorialState", "openFlags", "reason", "snippet"]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  test("the whole real catalogue builds, with six facts and no Verified label", () => {
    const all = getOpportunities().filter((o) => o.trust !== "warning");
    expect(all.length).toBeGreaterThan(5);
    for (const o of all) {
      const facts = staticFacts({ opportunity: o, today: TODAY });
      expect(facts, o.slug).toHaveLength(6);
      for (const f of facts) {
        expect(f.value.length, `${o.slug} ${f.key}`).toBeGreaterThan(0);
        expect(JSON.stringify(f), `${o.slug} ${f.key}`).not.toMatch(VERIFIED);
        if (!f.known) expect(f.value).toBe("Not confirmed");
        if (f.source) expect(f.source.url).toMatch(/^https?:\/\//);
      }
    }
  });
});

test.describe("public change history: real events only", () => {
  test("a deadline change shows its date and the old and new values", () => {
    const h = buildHistory([row({})], { verification: undefined });
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ date: "2026-10-12", kind: "deadline_changed", title: "Deadline changed", detail: "From 1 Nov 2026 to 1 Dec 2026." });
  });

  test("closed, reopened, funding, eligibility, application link and source restored are described", () => {
    const rows = [
      row({ detail_type: "closed", fact_key: "status", old_value: "open", new_value: "closed", occurred_at: "2026-10-01T00:00:00Z" }),
      row({ detail_type: "opened", fact_key: "status", old_value: "closed", new_value: "open", occurred_at: "2026-10-02T00:00:00Z" }),
      row({ detail_type: "funding", fact_key: "funding", occurred_at: "2026-10-03T00:00:00Z" }),
      row({ detail_type: "eligibility", fact_key: "eligibility", occurred_at: "2026-10-04T00:00:00Z" }),
      row({ detail_type: "application_url", fact_key: "application_url", occurred_at: "2026-10-05T00:00:00Z" }),
      row({ entry_type: "source_event", detail_type: "source_restored", fact_key: null, materiality: "none", occurred_at: "2026-10-06T00:00:00Z" }),
    ];
    const h = buildHistory(rows, { verification: undefined });
    expect(h.map((x) => x.kind)).toEqual(["source_restored", "application_link_changed", "eligibility_changed", "funding_changed", "reopened", "closed"]);
    expect(h.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.title.length > 0)).toBe(true);
    expect(h[0].title).toBe("Source restored");
  });

  test("minor changes, unrecognised types, degraded events and no-change events are not invented into history", () => {
    const rows = [
      row({ materiality: "minor" }),
      row({ detail_type: "other", fact_key: "funding" }),
      row({ entry_type: "source_event", detail_type: "degraded", fact_key: null }),
      row({ entry_type: "source_event", detail_type: "no_meaningful_change", fact_key: null }),
      row({ entry_type: "source_event", detail_type: "material_change", fact_key: null }),
      row({ occurred_at: "not a date" }),
      row({ occurred_at: null }),
    ];
    expect(buildHistory(rows, { verification: undefined })).toEqual([]);
  });

  test("a change the listing record and the network both recorded on one day appears once", () => {
    const h = buildHistory([row({ detail_type: "eligibility", fact_key: "eligibility", occurred_at: "2026-10-10T00:00:00Z" })], listing());
    expect(h.filter((x) => x.kind === "eligibility_changed")).toHaveLength(1);
  });

  test("the listing's own 'changed' checks are history; confirmed and unconfirmed ones are not", () => {
    const h = buildHistory([], listing());
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ kind: "eligibility_changed", date: "2026-10-10" });
  });

  test("an empty history is an empty list (the page says there are no recorded changes)", () => {
    expect(buildPublicProvenance({ opportunity: listing({ verification: undefined }), today: TODAY }).history).toEqual([]);
  });

  test("newest first, and capped", () => {
    const rows = Array.from({ length: 80 }, (_, i) => row({ occurred_at: `2026-${String(1 + (i % 9)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00Z`, new_value: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}`, old_value: null }));
    const h = buildHistory(rows, { verification: undefined }, 50);
    expect(h.length).toBeLessThanOrEqual(50);
    const dates = h.map((x) => x.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });
});
