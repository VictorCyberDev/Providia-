import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test.describe("M3 audit integrity and source health", () => {
  test("repeated identical source content remains an observable re-check", () => {
    const core = readFileSync("supabase/migrations/0024_m3_editorial_provenance_core.sql", "utf8");

    expect(core).not.toContain("unique (source_id, content_hash)");
    expect(core).toContain("opportunity_source_snapshots_source_hash_idx");
    expect(core).toContain("same content hash on multiple fetches");
  });

  test("change review is a separate append-only ledger and detection events lose mutable review columns", () => {
    const review = readFileSync("supabase/migrations/0031_m3_change_review_ledger.sql", "utf8");
    const integrity = readFileSync("supabase/migrations/0032_m3_audit_integrity_and_source_health.sql", "utf8");

    expect(review).toContain("create table if not exists public.opportunity_change_reviews");
    expect(review).toContain("m3_change_reviews_append_only");
    expect(integrity).toContain("drop column if exists review_state");
    expect(integrity).toContain("opportunity_change_reviews_single_resolution_uq");
    expect(integrity).toContain("Resolved change events are terminal");
  });

  test("fact hashes and reviewed fact evidence are enforced by trusted database functions", () => {
    const integrity = readFileSync("supabase/migrations/0032_m3_audit_integrity_and_source_health.sql", "utf8");

    expect(integrity).toContain("extensions.digest");
    expect(integrity).toContain("new.fact_hash := private.m3_fact_hash(new.fact_value)");
    expect(integrity).toContain("opportunity_fact_evidence_verified_audit");
    expect(integrity).toContain("revoke insert on public.opportunity_fact_evidence from service_role");
    expect(integrity).toContain("m3_record_fact_evidence");
    expect(integrity).toContain("Reviewed fact evidence requires an editorial actor reference");
  });

  test("source classification is immutable and source health is function-owned", () => {
    const integrity = readFileSync("supabase/migrations/0032_m3_audit_integrity_and_source_health.sql", "utf8");
    const failClosed = readFileSync("supabase/migrations/0033_m3_fail_closed_required_facts_and_source_health.sql", "utf8");

    expect(integrity).toContain("M3 source identity/classification is immutable");
    expect(integrity).toContain("revoke update on public.opportunity_sources from service_role");
    expect(failClosed).toContain("v_old_status = 'active' and p_status <> 'active'");
    expect(failClosed).toContain("Verified evidence source is no longer active");
    expect(failClosed).toContain("never restores strict_verified");
  });

  test("strict verification persists its fact set and exact evidence ids", () => {
    const integrity = readFileSync("supabase/migrations/0032_m3_audit_integrity_and_source_health.sql", "utf8");

    expect(integrity).toContain("verified_fact_keys text[]");
    expect(integrity).toContain("'evidence_id', v_evidence_id");
    expect(integrity).toContain("verified_fact_keys = (");
    expect(integrity).toContain("v_evidence_refs");
  });

  test("minimum facts fail closed over known consequential evidence", () => {
    const failClosed = readFileSync("supabase/migrations/0033_m3_fail_closed_required_facts_and_source_health.sql", "utf8");

    expect(failClosed).toContain("language_requirements");
    expect(failClosed).toContain("select e.fact_key");
    expect(failClosed).toContain("not exists (\n        select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id");
  });
});
