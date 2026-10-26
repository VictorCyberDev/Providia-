import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { GET as consoleGet } from "../../src/app/api/sources/admin/route";
import { POST as actionPost } from "../../src/app/api/sources/admin/action/route";
import { POST as correctionPost } from "../../src/app/api/sources/corrections/route";

const read = (f: string) => readFileSync(f, "utf8");
const code = (f: string) => read(f).split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const V = "supabase/migrations/0096_provenance_admin_read_models.sql";
const F = "supabase/migrations/0097_provenance_apply_correction.sql";

test.describe("migrations 0096 and 0097 (text checks; behaviour is proved in tests/sql/provenance-*.sql)", () => {
  test("they stay inside the M12 range, are additive, and say how to roll back", () => {
    for (const f of [V, F]) {
      const text = read(f);
      expect(text, f).toMatch(/^-- 009[67]_/);
      expect(text, f).toMatch(/Rollback:/);
      expect(code(f), f).not.toMatch(/\b(drop|truncate|alter\s+table|delete\s+from)\b/i);
    }
  });

  test("the read models are security_invoker and closed to every client role", () => {
    const sql = code(V);
    expect((sql.match(/create or replace view/g) ?? []).length).toBe(2);
    expect((sql.match(/security_invoker = true/g) ?? []).length).toBe(2);
    expect(sql).toMatch(/revoke all on public\.provenance_stale_verification, public\.provenance_source_overview from public, anon, authenticated;/);
    expect(sql).toMatch(/grant select on public\.provenance_stale_verification, public\.provenance_source_overview to service_role;/);
    expect(sql).not.toMatch(/to (anon|authenticated|public)\b/);
  });

  test("applying a correction goes only through the M3 evidence gate, as reviewed evidence, and edits no listing or verification", () => {
    const sql = code(F);
    expect(sql).toMatch(/private\.m3_record_fact_evidence\(/);
    expect(sql).toMatch(/'supported', 'reviewed'/);
    expect(sql).not.toMatch(/'verified'/);
    expect(sql).not.toMatch(/update\s+public\.opportunity_cycles|update\s+public\.opportunity_cycle_editorial_state|insert\s+into\s+public\.opportunity_fact_evidence/i);
    expect(sql).not.toMatch(/m3_verify_cycle|strict_verified/);
    expect(sql).toMatch(/security definer/);
    expect(sql).toMatch(/set search_path = pg_catalog, public/);
    expect(sql).toMatch(/revoke all on function public\.provenance_apply_correction\(bigint, bigint, bigint, text, text\) from public, anon, authenticated;/);
    expect(sql).toMatch(/grant execute on function public\.provenance_apply_correction\(bigint, bigint, bigint, text, text\) to service_role;/);
    expect(sql).not.toMatch(/grant execute[^;]*to (anon|authenticated|public)\b/);
  });
});

test.describe("the admin routes are closed without an admin session", () => {
  test("console read and actions answer without touching data when nobody is signed in as an admin", async () => {
    const get = await consoleGet(new Request("http://localhost/api/sources/admin"));
    expect([401, 403, 503]).toContain(get!.status);
    const post = await actionPost(new Request("http://localhost/api/sources/admin/action", { method: "POST", body: JSON.stringify({ action: "clear_flag", flagId: 1, note: "x y z" }) }));
    expect([401, 403, 503]).toContain(post!.status);
    const forged = await actionPost(new Request("http://localhost/api/sources/admin/action", { method: "POST", headers: { authorization: "Bearer not-a-real-token", "x-admin": "1" }, body: JSON.stringify({ action: "clear_flag", flagId: 1, note: "x y z" }) }));
    expect([401, 403, 503]).toContain(forged!.status);
  });

  test("the public intake answers a bad request with a 4xx and an unconfigured database with a 503, never a 500", async () => {
    const bad = await correctionPost(new Request("http://localhost/api/sources/corrections", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }));
    expect(bad.status).toBe(400);
    const good = await correctionPost(new Request("http://localhost/api/sources/corrections", { method: "POST", headers: { "content-type": "application/json", "x-real-ip": "198.51.100.77" }, body: JSON.stringify({ provider: "alpha-trust", fact: "deadline", claimed: "2026-12-15" }) }));
    expect(good.status).toBe(503);
  });
});
