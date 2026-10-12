import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test.describe("M3 strict verification basis invalidation", () => {
  test("correcting evidence used by the latest verification forces re-verification", () => {
    const sql = readFileSync("supabase/migrations/0035_m3_verification_basis_invalidation.sql", "utf8");

    expect(sql).toContain("m3_latest_verification_uses_evidence");
    expect(sql).toContain("p_correction_of_id is not null");
    expect(sql).toContain("Verification-basis evidence was corrected");
    expect(sql).toContain("'reverify_required'");
  });

  test("new unresolved evidence on a verified fact fails closed", () => {
    const sql = readFileSync("supabase/migrations/0035_m3_verification_basis_invalidation.sql", "utf8");

    expect(sql).toContain("p_evidence_status in ('conflicting','withdrawn','unresolved')");
    expect(sql).toContain("p_review_state <> 'rejected'");
    expect(sql).toContain("New unresolved evidence affects a verified fact");
  });

  test("source health invalidates only cycles whose latest verification actually used that source", () => {
    const sql = readFileSync("supabase/migrations/0035_m3_verification_basis_invalidation.sql", "utf8");

    expect(sql).toContain("ev.event_type = 'verification'");
    expect(sql).toContain("ev.to_state = 'verified'");
    expect(sql).toContain("e.source_id = p_source_id");
    expect(sql).toContain("A source used by the latest strict verification is no longer active");
  });

  test("historical evidence refs are parsed without unsafe bigint casts", () => {
    const sql = readFileSync("supabase/migrations/0035_m3_verification_basis_invalidation.sql", "utf8");

    expect(sql).toContain("when (ref->>'evidence_id') ~ '^[0-9]+$' then (ref->>'evidence_id')::bigint");
    expect(sql).toContain("else null");
  });
});
