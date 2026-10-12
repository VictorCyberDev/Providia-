import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test.describe("M3 verification projection exit consistency", () => {
  test("closing or withdrawing a strict cycle clears the M2 verified projection", () => {
    const sql = readFileSync("supabase/migrations/0033_m3_projection_exit_consistency.sql", "utf8");

    expect(sql).toContain("p_to_state in ('closed','withdrawn')");
    expect(sql).toContain("verification_state = 'unverified'");
    expect(sql).toContain("change_state = 'unchanged'");
  });

  test("recovering an unavailable source fails closed until review", () => {
    const sql = readFileSync("supabase/migrations/0033_m3_projection_exit_consistency.sql", "utf8");

    expect(sql).toContain("v_from = 'source_unavailable'");
    expect(sql).toContain("p_to_state in ('source_captured','editorial_review')");
    expect(sql).toContain("verification_state = 'unverified'");
    expect(sql).toContain("change_state = 'unknown'");
  });
});
