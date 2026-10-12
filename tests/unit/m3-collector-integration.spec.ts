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
});
