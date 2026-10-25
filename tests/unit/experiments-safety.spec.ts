import { expect, test } from "@playwright/test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { CRON_RPC, OPERATOR_RPC, PUBLIC_RPC } from "../../src/lib/experiments/db";

const MIG = ["0080_experiments_registry", "0081_experiments_exposure", "0082_experiments_analysis_decisions", "0083_experiments_api", "0084_experiments_read_models"];
const strip = (s: string) => s.replace(/--[^\n]*/g, "");
const raw = MIG.map((n) => readFileSync(`supabase/migrations/${n}.sql`, "utf8"));
const all = raw.map(strip).join("\n");

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const CODE_DIRS = ["src/domain/experiments", "src/lib/experiments", "src/app/api/experiments", "src/components/experiments"];
const codeFiles = CODE_DIRS.flatMap(walk).filter((f) => /\.tsx?$/.test(f));

const GROWTH_WRITABLE = ["growth_experiments", "growth_hypotheses", "growth_experiment_outcomes", "growth_decisions", "growth_decision_evidence"];

const GROWTH_READABLE = [...GROWTH_WRITABLE, "growth_demand_observations", "growth_demand_objects"];

test.describe("experiments: SQL safety boundary (static)", () => {
  test("migrations stay inside the assigned range, are additive and carry a rollback note", () => {
    const files = readdirSync("supabase/migrations").filter((f) => /^008[0-4]_/.test(f));
    expect(files.sort()).toEqual(MIG.map((m) => `${m}.sql`).sort());
    for (const r of raw) {
      expect(r).toMatch(/Rollback:/);
      expect(strip(r)).not.toMatch(/\bdrop table\b(?!.*if exists)/i); // nothing is dropped by these migrations
      expect(strip(r)).not.toMatch(/\btruncate\b/i);
    }
    // the only ALTER of an existing table is the additive column list (plus its index) on growth_experiments
    const alters = [...all.matchAll(/alter table (?:public\.)?([\w%]+)/gi)].map((m) => m[1]!.toLowerCase()).filter((t) => !/^%i$/.test(t));
    for (const t of alters) expect(["growth_experiments", "experiment_surfaces", "%i"].includes(t) || t.startsWith("experiment_") || t === "%i", `unexpected alter of ${t}`).toBe(true);
    expect(all).not.toMatch(/alter table (?:public\.)?growth_experiments\s+(?:drop|alter column|rename)/i);
  });

  test("every new table is experiment_*, enables RLS, revokes client access and has no client policy or grant", () => {
    const tables = [...all.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]!);
    expect(tables.sort()).toEqual(["experiment_analyses", "experiment_audit_log", "experiment_decision_observations", "experiment_decisions", "experiment_exposures", "experiment_idempotency", "experiment_learnings", "experiment_metric_events", "experiment_surfaces"]);
    for (const t of tables) expect(new RegExp(`'${t}'|alter table public\\.${t} enable row level security`).test(all), `${t} must enable RLS`).toBe(true);
    expect(all).toMatch(/enable row level security/);
    expect(all).toMatch(/revoke all on table public\.%I from public, anon, authenticated/);
    expect(all).toMatch(/revoke all on table public\.experiment_surfaces from public, anon, authenticated/);
    expect(all).not.toMatch(/grant [^;]*\bto\b[^;]*\b(anon|authenticated)\b/i);
    expect(all).not.toMatch(/create policy[^;]*\bto (anon|authenticated|public)\b/i);
  });

  test("SQL writes only touch experiment_* tables and the five growth tables M28 extends", () => {
    const offenders: string[] = [];
    for (const m of all.matchAll(/\b(insert into|update(?=[ \t]+(?:public\.)?\w+[ \t]+set\b)|delete from|truncate(?: table)?)[ \t]+(?:only[ \t]+)?(?:public\.)?([\w%]+)/gi)) {
      const target = m[2]!.toLowerCase();
      if (target === "set" || target === "%i" || target.startsWith("experiment_") || GROWTH_WRITABLE.includes(target)) continue;
      offenders.push(m[0]);
    }
    expect(offenders).toEqual([]);
  });

  test("experiments_owner is only ever granted experiment_* and the named growth tables, never a protected one", () => {
    const grants = [...all.matchAll(/grant ([^;]*?) on (?:table )?([^;]*?) to experiments_owner/gi)].map((m) => ({ priv: m[1]!.toLowerCase(), targets: m[2]!.split(",").map((t) => t.trim().replace(/^public\./, "")) }));
    expect(grants.length).toBeGreaterThan(8);
    for (const g of grants) {
      for (const t of g.targets) {
        if (t === "schema public" || t.toLowerCase() === "%i") continue;
        expect(t.startsWith("experiment_") || GROWTH_READABLE.includes(t), `grant on ${t}`).toBe(true);
      }
    }
    // the loops that grant on %I only iterate experiment_* names
    const arrays = [...all.matchAll(/unnest\(array\[([^\]]*)\]\)/g)].flatMap((m) => [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!));
    expect(arrays.length).toBeGreaterThan(10);
    for (const name of arrays) expect(name.startsWith("experiment_") || GROWTH_READABLE.includes(name), `looped grant on ${name}`).toBe(true);
    // append-only histories get no update/delete grant
    for (const g of grants) {
      if (g.targets.some((t) => ["experiment_analyses", "experiment_decisions", "experiment_learnings", "experiment_audit_log", "growth_decisions", "growth_decision_evidence"].includes(t))) {
        expect(g.priv).not.toMatch(/update|delete|truncate/);
      }
    }
    expect(all).not.toMatch(/grant [^;]*\bon (?:all tables|all functions|all sequences)/i);
    for (const protectedTable of ["profiles", "referrals", "learner_evidence", "user_state", "payments", "subscriptions", "certificates"]) {
      expect(all, protectedTable).not.toMatch(new RegExp(`\\b(from|into|update|join|table)\\s+(public\\.)?${protectedTable}\\b`, "i"));
    }
  });

  test("every verb function is defined as SECURITY DEFINER with a pinned search_path, and handed to experiments_owner", () => {
    const fns = [...all.matchAll(/create or replace function public\.(experiments_api_\w+)\(([^)]*)\) returns jsonb\s+language (\w+)([^$]*?)as \$\$/g)];
    expect(fns.length).toBe(16);
    for (const f of fns) {
      expect(f[4], f[1]).toMatch(/security definer/);
      expect(f[4], f[1]).toMatch(/set search_path = public, pg_temp/);
    }
    expect(all).toMatch(/alter function %s owner to experiments_owner/);
    expect(all).toMatch(/revoke all on function %s from public, anon, authenticated/);
    expect(all).toMatch(/grant execute on function %s to service_role/);
  });

  test("the code allowlists and the SQL functions agree exactly", () => {
    const defined = [...all.matchAll(/create or replace function public\.(experiments_api_\w+)\(/g)].map((m) => m[1]!).sort();
    const allowed = new Set<string>([...OPERATOR_RPC, ...PUBLIC_RPC, ...CRON_RPC]);
    for (const a of allowed) expect(defined, a).toContain(a);
    for (const d of defined) expect(allowed.has(d), `${d} is defined in SQL but reachable from no door`).toBe(true);
    // the anonymous door can never decide, define, start, stop, analyse or list
    for (const fn of PUBLIC_RPC) expect(fn).toMatch(/running_config|log_exposure|record_metric/);
    // deciding and defining are operator-only (never cron, never anonymous)
    for (const fn of ["experiments_api_define", "experiments_api_start", "experiments_api_stop", "experiments_api_record_decision"]) {
      expect(CRON_RPC as readonly string[]).not.toContain(fn);
      expect(PUBLIC_RPC as readonly string[]).not.toContain(fn);
    }
  });
});

test.describe("experiments: code reach", () => {
  test("no experiments code imports payments, billing, plans, auth internals, evidence, certificates or opportunity truth", () => {
    expect(codeFiles.length).toBeGreaterThan(15);
    const banned = /from ["']@\/(lib\/(paystack|payments|plan-server|plan|career|learn|mastery|lecturer|collector|opportunit\w*|billing\w*)|app\/api\/pay|domain\/(career|learn|opportunit\w*))/;
    for (const f of codeFiles) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(banned);
      // surfaces.ts names "paystack" only as a DENY token
      if (!f.endsWith("domain/experiments/surfaces.ts")) expect(src, f).not.toMatch(/paystack|process\.env\.(SUPABASE_SECRET|PAYSTACK)/i);
      expect(src, f).not.toMatch(/\.from\(["'`]/); // no direct table access: SQL verbs only
    }
  });

  test("the only database door is the allowlisted RPC wrapper", () => {
    for (const f of codeFiles) {
      const src = readFileSync(f, "utf8");
      if (f.endsWith("src/lib/experiments/db.ts")) continue;
      expect(src, f).not.toMatch(/adminDb\(|createClient\(/);
    }
    expect(readFileSync("src/lib/experiments/db.ts", "utf8")).toMatch(/guardRpc/);
  });

  test("the admin API is GET only and the admin component never writes", () => {
    const route = readFileSync("src/app/api/experiments/admin/route.ts", "utf8");
    expect(route).toMatch(/export async function GET/);
    expect(route).not.toMatch(/export (async function|const) (POST|PUT|PATCH|DELETE)/);
    expect(route).toMatch(/adminOnly/);
    const ui = readFileSync("src/components/experiments/ExperimentsAdmin.tsx", "utf8");
    expect(ui).not.toMatch(/adminPost|method:\s*["'](POST|PUT|PATCH|DELETE)/);
    expect(ui).not.toMatch(/<button|<form|onClick|onSubmit/);
  });

  test("the cron and operator routes authenticate before any database door is opened", () => {
    const sweep = readFileSync("src/app/api/experiments/sweep/route.ts", "utf8");
    expect(sweep.indexOf("cronSecretOk")).toBeGreaterThan(-1);
    expect(sweep.indexOf("cronSecretOk")).toBeLessThan(sweep.indexOf("cronRpc()"));
    const verb = readFileSync("src/app/api/experiments/[verb]/route.ts", "utf8");
    expect(verb).toMatch(/GROWTH_OPERATOR_TOKEN/);
    expect(verb).toMatch(/status: 404/);
  });

  test("the public endpoints expose no read of experiment data and set no cookies", () => {
    for (const f of ["exposure", "metric"]) {
      const src = readFileSync(`src/app/api/experiments/${f}/route.ts`, "utf8");
      expect(src).toMatch(/publicRpc/);
      expect(src).not.toMatch(/operatorRpc|cronRpc|Set-Cookie|cookies\(\)/i);
      expect(src).toMatch(/export async function POST/);
      expect(src).not.toMatch(/export (async function|const) GET/);
    }
  });
});
