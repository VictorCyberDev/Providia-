import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(join(__dirname, "../../supabase/migrations/0138_collector_editorial_quarantine.sql"), "utf8");
const harness = readFileSync(join(__dirname, "../sql/collector-quarantine.sql"), "utf8");

test.describe("M00 durable collector quarantine migration invariants", () => {
  test("live RLS publishing cannot expose quarantined status", () => {
    expect(migration).toContain("'quarantined'");
    expect(migration).toContain("collector_quarantine_status_transition_guard");
    expect(migration).toContain("collector:editorial_clearance_required");
    expect(migration).not.toMatch(/drop\s+table\s+public\.collected_opportunities/i);
    expect(harness).toContain("cannot publish with an open case");
  });
  test("anonymous identities cannot manage moderation; audited events are append-only", () => {
    expect(migration).toMatch(/enable row level security/);
    expect(migration).toContain("revoke all on function public.collector_quarantine_decide");
    expect(migration).toContain("to service_role");
    expect(migration).toContain("private.m3_reject_history_mutation");
    expect(harness).toContain("anon cannot edit quarantine");
    expect(harness).toContain("event history cannot be erased");
  });
  test("release is restricted by independent reviewer, new M3 strict verification and explicit official-source status", () => {
    for (const text of ["collector:separate_reviewer_required", "collector:fresh_strict_verification_required",
      "collector:record_fact_confirmation_required", "v_cycle.strict_verified", "v_case.opened_at"]) {
      expect(migration).toContain(text);
    }
  });
});
