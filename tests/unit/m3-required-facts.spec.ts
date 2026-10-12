import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test.describe("M3 minimum strict-verification fact gate", () => {
  test("caller cannot under-specify the consequential fact set", () => {
    const sql = readFileSync("supabase/migrations/0030_m3_minimum_verification_fact_gate.sql", "utf8");

    expect(sql).toContain("m3_minimum_required_facts");
    for (const fact of ["status", "deadline", "funding", "eligibility", "requirements", "official_url"]) {
      expect(sql).toContain(`'${fact}'::text`);
    }
    expect(sql).toContain("case when c.opens_on is not null then 'opens_on'::text end");
    expect(sql).toContain("case when c.application_url is not null then 'application_url'::text end");
    expect(sql).toContain("where not (f.fact = any(p_required_facts))");
    expect(sql).toContain("Strict verification fact set is incomplete; missing");
  });

  test("minimum-fact policy still preserves the snapshot freshness and conflict gates", () => {
    const sql = readFileSync("supabase/migrations/0030_m3_minimum_verification_fact_gate.sql", "utf8");

    expect(sql).toContain("e.evidence_status in ('conflicting','withdrawn','unresolved')");
    expect(sql).toContain("join public.opportunity_source_snapshots snap on snap.id = e.snapshot_id");
    expect(sql).toContain("and snap.available");
    expect(sql).toContain("snap.id = v_latest_after_snapshot_id");
    expect(sql).toContain("snap.fetched_at >= v_latest_change_at");
    expect(sql).toContain("verification_state = 'verified'");
  });
});
