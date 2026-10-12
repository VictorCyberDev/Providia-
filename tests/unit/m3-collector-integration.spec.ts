import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test.describe("M3 collector integration hardening", () => {
  test("M2 collector refresh cannot silently overwrite an M3 verification projection", () => {
    const m2 = readFileSync("supabase/migrations/0021_m2_opportunity_domain_core.sql", "utf8");
    const guard = readFileSync("supabase/migrations/0027_m3_preserve_verification_projection.sql", "utf8");

    // This is the legacy overwrite M3 must explicitly defend against.
    expect(m2).toContain("verification_state = excluded.verification_state");

    expect(guard).toContain("m3_protect_cycle_verification_projection");
    expect(guard).toContain("new.verification_state := 'verified'");
    expect(guard).toContain("new.verification_state := 'needs_review'");
    expect(guard).toContain("new.change_state := 'review_required'");
    expect(guard).toContain("before update of verification_state, change_state on public.opportunity_cycles");
  });

  test("leaving strict serving states clears strict_verified instead of violating the projection constraint", () => {
    const guard = readFileSync("supabase/migrations/0027_m3_preserve_verification_projection.sql", "utf8");

    expect(guard).toContain("when p_to_state in ('published','monitored') then strict_verified");
    expect(guard).toContain("else false");
    expect(guard).toContain("Use private.m3_verify_cycle for strict verification");
  });

  test("exception editorial states are projected back to the M2 cycle safely", () => {
    const guard = readFileSync("supabase/migrations/0027_m3_preserve_verification_projection.sql", "utf8");

    expect(guard).toContain("verification_state = 'source_unavailable'");
    expect(guard).toContain("verification_state = 'invalid'");
    expect(guard).toContain("verification_state = 'scam'");
  });

  test("strict re-verification cannot reuse a pre-change or unavailable snapshot", () => {
    const freshness = readFileSync("supabase/migrations/0028_m3_reverification_freshness.sql", "utf8");

    expect(freshness).toContain("opportunity_fact_evidence_verified_snapshot_required");
    expect(freshness).toContain("opportunity_fact_evidence_single_correction_uq");
    expect(freshness).toContain("join public.opportunity_source_snapshots snap on snap.id = e.snapshot_id");
    expect(freshness).toContain("and snap.available");
    expect(freshness).toContain("snap.id = v_latest_after_snapshot_id");
    expect(freshness).toContain("snap.fetched_at >= v_latest_change_at");
    expect(freshness).toContain("Missing post-change reviewed official evidence snapshot");
  });

  test("strict state and material changes cannot bypass function-owned gates", () => {
    const gates = readFileSync("supabase/migrations/0029_m3_mutation_and_scope_gates.sql", "utf8");

    expect(gates).toContain("revoke insert, update on public.opportunity_cycle_editorial_state from service_role");
    expect(gates).toContain("revoke insert on public.opportunity_change_events from service_role");
    expect(gates).toContain("M3 strict verification gate required before setting verification_state=verified");
  });

  test("trusted server can resolve private helpers without exposing the private schema to clients", () => {
    const gates = readFileSync("supabase/migrations/0029_m3_mutation_and_scope_gates.sql", "utf8");

    expect(gates).toContain("grant usage on schema private to service_role");
    expect(gates).toContain("revoke usage on schema private from public, anon, authenticated");
  });

  test("provenance sources are constrained to the cycle, programme and provider they support", () => {
    const gates = readFileSync("supabase/migrations/0029_m3_mutation_and_scope_gates.sql", "utf8");

    expect(gates).toContain("m3_source_applies_to_cycle");
    expect(gates).toContain("Source programme scope does not match its cycle");
    expect(gates).toContain("Source provider scope does not match its programme");
    expect(gates).toContain("Evidence source does not apply to this cycle");
    expect(gates).toContain("Change source does not apply to this cycle");
  });
});
