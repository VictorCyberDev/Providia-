import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import {
  CONSEQUENTIAL_FACTS,
  canTransitionEditorialState,
  classifyChange,
  currentEvidenceRows,
  diffConsequentialFacts,
  evidenceDensity,
  evidenceHash,
  evaluateStrictVerification,
  nextStateAfterChanges,
  normalizeSourceUrl,
  sourceTier,
  stableJson,
} from "../../src/lib/editorial-provenance.mjs";

const supportedEvidence = (facts = CONSEQUENTIAL_FACTS) =>
  facts.map((factKey) => ({
    factKey,
    evidenceStatus: "supported",
    reviewState: "verified",
    sourceTier: 1,
    verifiedAt: "2026-10-12T08:00:00Z",
  }));

test.describe("M3 editorial provenance and change intelligence", () => {
  test("source hierarchy is deterministic and URL normalization removes tracking noise", () => {
    expect(sourceTier("official_owner")).toBe(1);
    expect(sourceTier("official_application")).toBe(1);
    expect(sourceTier("official_announcement")).toBe(2);
    expect(sourceTier("reputable_secondary")).toBe(3);
    expect(sourceTier("community_discovery")).toBe(4);
    expect(sourceTier("invented")).toBeNull();
    expect(normalizeSourceUrl("https://WWW.Example.org/program//apply/?utm_source=x&b=2&a=1#deadline"))
      .toBe("https://example.org/program/apply?a=1&b=2");
  });

  test("canonical evidence hashing ignores object key order but preserves array order", () => {
    expect(stableJson({ b: 2, a: { y: 2, x: 1 } })).toBe('{"a":{"x":1,"y":2},"b":2}');
    expect(evidenceHash({ b: 2, a: 1 })).toBe(evidenceHash({ a: 1, b: 2 }));
    expect(evidenceHash({ a: [1, 2] })).not.toBe(evidenceHash({ a: [2, 1] }));
  });

  test("publishing and freshness never manufacture strict verification", () => {
    const noEvidence = evaluateStrictVerification({
      evidence: [], requiredFacts: ["deadline", "funding"], editorialReviewCompleted: true, published: true,
    });
    expect(noEvidence.verified).toBe(false);
    expect(noEvidence.reasons).toContain("unsupported:deadline");
    expect(noEvidence.reasons).toContain("unsupported:funding");

    const complete = evaluateStrictVerification({
      evidence: supportedEvidence(["deadline", "funding"]),
      requiredFacts: ["deadline", "funding"], editorialReviewCompleted: true, published: false,
    });
    expect(complete.verified).toBe(true);
  });

  test("commercial influence can never produce Providia Verified", () => {
    const result = evaluateStrictVerification({
      evidence: supportedEvidence(["deadline"]), requiredFacts: ["deadline"],
      editorialReviewCompleted: true, commercialInfluence: true,
    });
    expect(result.verified).toBe(false);
    expect(result.reasons).toContain("commercial_influence_forbidden");
  });

  test("unknown, conflicting and lower-tier evidence fail closed", () => {
    const evidence = [
      { factKey: "deadline", evidenceStatus: "supported", reviewState: "verified", sourceTier: 3, verifiedAt: "2026-10-12T08:00:00Z" },
      { factKey: "funding", evidenceStatus: "conflicting", reviewState: "reviewed", sourceTier: 1, verifiedAt: "2026-10-12T08:00:00Z" },
    ];
    const result = evaluateStrictVerification({
      evidence, requiredFacts: ["deadline", "funding", "eligibility"], editorialReviewCompleted: true,
    });
    expect(result.verified).toBe(false);
    expect(result.reasons).toContain("unsupported:deadline");
    expect(result.reasons).toContain("conflict:funding");
    expect(result.reasons).toContain("unsupported:eligibility");
    expect(result.evidenceDensity).toBe(0);
  });

  test("append-only correction resolves the current evidence head without deleting history", () => {
    const evidence = [
      { id: 10, factKey: "deadline", evidenceStatus: "conflicting", reviewState: "reviewed", sourceTier: 1 },
      {
        id: 11, correctionOfId: 10, factKey: "deadline", evidenceStatus: "supported", reviewState: "verified",
        sourceTier: 1, verifiedAt: "2026-10-12T08:00:00Z",
      },
    ];
    expect(evidence).toHaveLength(2);
    expect(currentEvidenceRows(evidence)).toEqual([evidence[1]]);
    expect(evaluateStrictVerification({ evidence, requiredFacts: ["deadline"], editorialReviewCompleted: true }).verified).toBe(true);
  });

  test("material source changes deterministically force re-verification", () => {
    const changes = diffConsequentialFacts(
      { deadline: "2026-12-08", funding: { tuition: true }, application_url: "https://example.org/apply" },
      { deadline: "2027-01-05", funding: { tuition: true }, application_url: "https://example.org/apply" },
    );
    expect(changes).toEqual([{ factKey: "deadline", oldValue: "2026-12-08", newValue: "2027-01-05", materiality: "material" }]);
    expect(nextStateAfterChanges("monitored", changes)).toBe("reverify_required");
    expect(classifyChange("status", "live", "withdrawn")).toBe("critical");
    expect(nextStateAfterChanges("verified", [])).toBe("verified");
  });

  test("evidence density reports official reviewed coverage without pretending to be verification", () => {
    expect(evidenceDensity({
      evidence: supportedEvidence(["deadline", "funding"]),
      requiredFacts: ["deadline", "funding", "eligibility", "requirements"],
    })).toBe(0.5);
  });

  test("editorial state machine prevents publication shortcuts and uses the strict verification gate", () => {
    expect(canTransitionEditorialState("discovered", "source_captured")).toBe(true);
    expect(canTransitionEditorialState("structured", "editorial_review")).toBe(true);
    expect(canTransitionEditorialState("editorial_review", "published")).toBe(false);
    expect(canTransitionEditorialState("editorial_review", "verified")).toBe(false);
    expect(canTransitionEditorialState("verified", "published")).toBe(true);
    expect(canTransitionEditorialState("monitored", "reverify_required")).toBe(true);
  });

  test("database contract is server-only, append-only and caller cannot downgrade consequential change", () => {
    const core = readFileSync("supabase/migrations/0024_m3_editorial_provenance_core.sql", "utf8");
    const change = readFileSync("supabase/migrations/0025_m3_change_intelligence.sql", "utf8");
    const hardening = readFileSync("supabase/migrations/0026_m3_provenance_integrity_hardening.sql", "utf8");
    const all = `${core}\n${change}\n${hardening}`;

    for (const table of [
      "opportunity_sources", "opportunity_source_snapshots", "opportunity_cycle_editorial_state",
      "opportunity_editorial_events", "opportunity_fact_evidence", "opportunity_change_events",
    ]) {
      expect(all).toContain(`alter table public.${table} enable row level security`);
      expect(all).toContain(`revoke all on public.${table} from public, anon, authenticated`);
    }

    expect(core).toContain("M3 history is append-only");
    expect(core).toContain("m3_fact_evidence_append_only");
    expect(change).toContain("m3_change_events_append_only");
    expect(change).toContain("Use private.m3_verify_cycle for strict verification");
    expect(hardening).toContain("M3 state initialized; legacy verification was not inherited");
    expect(hardening).toContain("Correction must supersede evidence for the same cycle and fact");
    expect(hardening).toContain("not exists (select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id)");
    expect(hardening).toContain("when p_fact_key = any(array[");
    expect(hardening).toContain("Publication transition requires prior strict verification");
    expect(hardening).toContain("verification_state = 'needs_review'");
    expect(hardening).toContain("change_state = 'review_required'");
    expect(core).not.toContain("on all sequences in schema public");
    expect(all).not.toMatch(/grant\s+(?:select|insert|update|delete|all)[^;]*\s+to\s+(?:anon|authenticated)/i);
  });
});
