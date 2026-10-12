import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test.describe("M3 append-only change review ledger", () => {
  test("change detections stay immutable while reviews append separately", () => {
    const sql = readFileSync("supabase/migrations/0031_m3_change_review_ledger.sql", "utf8");

    expect(sql).toContain("create table if not exists public.opportunity_change_reviews");
    expect(sql).toContain("m3_change_reviews_append_only");
    expect(sql).toContain("drop index if exists public.opportunity_change_events_pending_material_idx");
    expect(sql).toContain("revoke insert, update, delete on public.opportunity_change_reviews from service_role");
    expect(sql).toContain("grant select on public.opportunity_change_reviews to service_role");
    expect(sql).toContain("private.m3_review_change");
  });

  test("strict re-verification resolves change events by appending ledger rows", () => {
    const sql = readFileSync("supabase/migrations/0031_m3_change_review_ledger.sql", "utf8");

    expect(sql).toContain("'resolved'");
    expect(sql).toContain("Resolved by strict cycle re-verification");
    expect(sql).toContain("where r.change_event_id = c.id and r.review_state = 'resolved'");
    expect(sql).not.toMatch(/update\s+public\.opportunity_change_events\s+set\s+review_state/i);
  });

  test("review rows cannot cross cycle boundaries", () => {
    const sql = readFileSync("supabase/migrations/0031_m3_change_review_ledger.sql", "utf8");

    expect(sql).toContain("Change review must reference an event from the same cycle");
    expect(sql).toContain("Change review editorial event must belong to the same cycle");
  });
});
