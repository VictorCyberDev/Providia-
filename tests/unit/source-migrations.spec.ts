import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(process.cwd(), "supabase/migrations");
const mine = readdirSync(dir).filter((f) => /^004[0-4]_source/.test(f)).sort();
const sql = Object.fromEntries(mine.map((f) => [f, readFileSync(join(dir, f), "utf8")]));
const all = Object.values(sql).join("\n");

test.describe("source network migrations (0040-0044) obey the execution contract", () => {
  test("they exist, in range, additive, with a rollback note", () => {
    expect(mine).toHaveLength(5);
    for (const [f, s] of Object.entries(sql)) {
      expect(s, f).toMatch(/rollback/i);
      expect(s, f).not.toMatch(/drop\s+table\s+(?!if exists)(?!public\.(source_|provider_))/i);
      expect(s.replace(/--.*$/gm, ""), f).not.toMatch(/\balter\s+table\s+public\.opportunity_(sources|source_snapshots|fact_evidence|change_events|editorial_events|cycle_editorial_state)\b/i);
      expect(s.replace(/--.*$/gm, ""), f).not.toMatch(/\bgrant\s+(insert|update|delete|all)\b[^;]*\bto\s+(anon|authenticated|public)\b/i);
    }
  });

  test("every new table has row level security and no client privileges", () => {
    const tables = [...all.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]!);
    expect(tables.length).toBeGreaterThanOrEqual(10);
    for (const t of tables) {
      expect(all, `RLS on ${t}`).toMatch(new RegExp(`alter table public\\.${t} enable row level security`));
      expect(all, `revoke on ${t}`).toMatch(new RegExp(`revoke all on [^;]*public\\.${t}[^;]* from public, anon, authenticated`));
      expect(all, `no client grant on ${t}`).not.toMatch(new RegExp(`grant [^;]*public\\.${t}[^;]* to (anon|authenticated)`));
    }
  });

  test("service_role can only SELECT the new tables: every write goes through a validating function", () => {
    expect(all).not.toMatch(/grant\s+(insert|update|delete|all)[^;]*public\.(provider_|source_)\w+[^;]*to\s+service_role/i);
  });

  test("every public function is security definer with a pinned search_path and is revoked from client roles", () => {
    const fns = [...all.matchAll(/create or replace function (public\.\w+)\(([^)]*)\)/g)];
    expect(fns.length).toBeGreaterThanOrEqual(11);
    for (const m of fns) {
      const name = m[1]!;
      const body = all.slice(m.index!, all.indexOf("$$;", all.indexOf("$$", m.index! + 20) + 2) + 3);
      expect(body, name).toMatch(/security definer/);
      expect(body, name).toMatch(/set search_path = pg_catalog, public/);
      expect(all, `revoke ${name}`).toMatch(new RegExp(`revoke all on function ${name.replace(".", "\\.")}\\([^)]*\\) from public, anon, authenticated`));
      expect(all, `grant ${name}`).toMatch(new RegExp(`grant execute on function ${name.replace(".", "\\.")}\\([^)]*\\) to service_role`));
    }
  });

  test("the recheck wrapper cannot verify, write evidence or edit a cycle", () => {
    const fn = sql["0042_source_recheck_functions.sql"]!.replace(/--.*$/gm, "");
    expect(fn).not.toMatch(/m3_verify_cycle/);
    expect(fn).not.toMatch(/m3_record_fact_evidence/);
    expect(fn).not.toMatch(/insert\s+into\s+public\.opportunity_fact_evidence/i);
    expect(fn).not.toMatch(/update\s+public\.opportunity_cycles/i);
    expect(fn).not.toMatch(/update\s+public\.opportunity_cycle_editorial_state/i);
    // it builds ON the existing M3 functions
    expect(fn).toMatch(/public\.m3_observe_source\(/);
    expect(fn).toMatch(/private\.m3_record_change\(/);
  });

  test("history tables are append-only by trigger", () => {
    for (const t of ["source_audit_log", "source_snapshot_facts", "source_events"]) expect(all).toMatch(new RegExp(`${t}_append_only\\s+before update or delete on public\\.${t}`));
  });
});
