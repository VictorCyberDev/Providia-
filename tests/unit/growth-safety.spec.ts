import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { OPERATOR_RPC, CRON_ONLY_RPC } from "../../src/lib/growth/db";
import { VERBS } from "../../src/lib/growth/verbs";

const MIG = ["0065_growth_core", "0066_growth_content_distribution", "0067_growth_referrals_partners_experiments", "0068_growth_sensing", "0069_growth_api"];
const sql = (n: string) => readFileSync(`supabase/migrations/${n}.sql`, "utf8");
const strip = (s: string) => s.replace(/--[^\n]*/g, "");
const all = MIG.map((n) => strip(sql(n))).join("\n");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

test.describe("growth: safety boundary (SQL grants and code reach)", () => {
  test("every growth table enables RLS, revokes client access and has no anon/authenticated policy or grant", () => {
    const tables = [...all.matchAll(/create table public\.(growth_\w+)/g)].map((m) => m[1]!);
    expect(tables.length).toBeGreaterThanOrEqual(23);
    for (const t of tables) {
      expect(all, t).toMatch(new RegExp(`'${t}'`)); // listed in the RLS/grant loop of its migration
    }
    expect(all).toMatch(/enable row level security/);
    expect(all).toMatch(/revoke all on table public\.%I from public, anon, authenticated/);
    expect(all).not.toMatch(/grant [^;]*\bto\b[^;]*\b(anon|authenticated)\b/i);
    expect(all).not.toMatch(/create policy[^;]*\bto (anon|authenticated|public)\b/i);
  });

  test("growth_owner is only ever granted growth_* tables", () => {
    const arrays = [...all.matchAll(/unnest\(array\[([^\]]*)\]\)/g)].flatMap((m) => [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => x[1]!));
    expect(arrays.length).toBeGreaterThan(20);
    for (const name of arrays) expect(name.startsWith("growth_"), name).toBe(true);
    // explicit grants to growth_owner name growth_ objects only
    for (const m of all.matchAll(/grant [^;]*? on (?:table )?(?:public\.)?([\w%]+)[^;]*? to growth_owner/gi)) expect(m[1]!.startsWith("growth_") || m[1] === "%I" || m[1] === "schema", m[0]).toBe(true);
    expect(all).not.toMatch(/grant [^;]*\bon (?:all tables|all functions|all sequences)/i);
  });

  test("growth SQL writes only growth_* tables (the single exception is the additive referrals columns)", () => {
    const withoutExceptions = all.replace(/alter table public\.referrals add column[^;]*;/g, "");
    const offenders: string[] = [];
    for (const m of withoutExceptions.matchAll(/\b(insert into|update(?=[ \t]+(?:public\.)?\w+[ \t]+set\b)|delete from|truncate(?: table)?|alter table|drop table)[ \t]+(?:only[ \t]+)?(?:public\.)?([\w%]+)/gi)) {
      const target = m[2]!.toLowerCase();
      if (target === "set" || target.startsWith("growth_") || target === "if" || target === "%i") continue;
      offenders.push(m[0]);
    }
    expect(offenders).toEqual([]);
    expect(all).not.toMatch(/create table public\.(?!growth_)/);
    // the referrals extension is additive
    expect(sql("0067_growth_referrals_partners_experiments")).toMatch(/alter table public\.referrals add column if not exists source_channel/);
    expect(all).not.toMatch(/alter table public\.referrals (drop|alter)/i);
  });

  test("growth SQL never names a protected domain table", () => {
    const protectedTables = ["profiles", "user_state", "learner_evidence", "career_goals", "billing", "payments", "subscriptions", "ai_usage", "opportunities", "opportunity_cycles", "opportunity_sources", "account_deletions"];
    // function bodies in the api migration (0069) may name none of them
    const api = strip(sql("0069_growth_api"));
    for (const t of protectedTables) expect(api, t).not.toMatch(new RegExp(`\\b${t}\\b`));
    // sensing (0068) may only READ user_state / referrals / learner_evidence / analytics_events, never write them
    const sense = strip(sql("0068_growth_sensing"));
    for (const t of protectedTables) expect(sense, t).not.toMatch(new RegExp(`(insert into|update|delete from|truncate)[ \\t]+(public\\.)?${t}\\b`, "i"));
  });

  test("every function in 0069 is owned by growth_owner, closed to clients and open to service_role only", () => {
    const api = sql("0069_growth_api");
    expect(api).toMatch(/alter function %s owner to growth_owner/);
    expect(api).toMatch(/revoke all on function %s from public, anon, authenticated/);
    expect(api).toMatch(/grant execute on function %s to service_role/);
    expect(api).toMatch(/p\.proname like 'growth\\_api\\_%'/);
    // security definer with a pinned search path on every growth_api_ function
    const fns = [...api.matchAll(/create or replace function public\.(growth_api_\w+)\([^)]*\) returns[\s\S]*?(?=\$\$;)/g)];
    expect(fns.length).toBe(OPERATOR_RPC.length);
    for (const f of fns) expect(f[0], f[1]).toMatch(/security definer set search_path = public, pg_temp/);
  });

  test("the operator allowlist equals the set of functions defined in 0069, and sensing functions are cron-only", () => {
    const defined = [...sql("0069_growth_api").matchAll(/create or replace function public\.(growth_api_\w+)/g)].map((m) => m[1]!).sort();
    expect([...OPERATOR_RPC].sort()).toEqual(defined);
    const sense = sql("0068_growth_sensing");
    for (const fn of CRON_ONLY_RPC) expect(sense, fn).toMatch(new RegExp(`function public\\.${fn}\\(`));
  });

  test("every HTTP verb maps to an allowlisted function and the vocabulary has no authority over protected domains", () => {
    for (const [name, def] of Object.entries(VERBS)) {
      if (def.rpc) expect((OPERATOR_RPC as readonly string[]).includes(def.rpc), name).toBe(true);
      expect(name, name).not.toMatch(/(pay|billing|subscri|plan_|eligib|certif|password|login|session_|user|profile|email|publish_opportunity|verify|evidence|grant_plus|delete_account)/);
    }
    expect(Object.keys(VERBS)).toEqual(expect.arrayContaining(["start_run", "record_signal", "upsert_demand_object", "record_observation", "record_decision", "create_content_asset", "create_content_version", "enqueue_distribution_job", "record_distribution_result", "record_experiment", "read_state", "resume"]));
  });

  test("growth code does not import payments, auth, accounts, billing, evidence or opportunity-write modules", () => {
    const files = [...walk("src/lib/growth"), ...walk("src/domain/growth"), ...walk("src/app/api/growth"), ...walk("src/app/api/cron/growth")];
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/(?:from|import\()\s*["']([^"']+)["']/g)) {
        const spec = m[1]!;
        expect(spec, `${f} imports ${spec}`).not.toMatch(/paystack|payments|\/pay\b|accounts|billing|plan-server|career\/evidence|collector\/(pipeline|observe)|supabase\/(server|client)|admin-server|@\/lib\/auth|\/auth\//);
        if (spec.startsWith("./")) expect(spec, f).toMatch(/^\.\/(auth|db|handler|verbs|scoring|sensing|external|canonical|kanon|score|normalize|intelligence|schemas|checkpoint)$/);
      }
      // the only place a database client is created is the guarded door
      if (!f.endsWith("src/lib/growth/db.ts")) expect(src, f).not.toMatch(/adminDb\(|createClient\(|\.from\(["']/);
    }
  });

  test("the cron route is a new file and the existing cron route is untouched by growth", () => {
    const growthCron = "src/app/api/cron/growth/[job]/route.ts";
    expect(statSync(growthCron).isFile()).toBe(true);
    expect(readFileSync(growthCron, "utf8")).toMatch(/"lifecycle"/);
    expect(readFileSync(growthCron, "utf8")).toMatch(/runLifecycleCycle/);
    const lifecycleCron = "src/app/api/cron/lifecycle/route.ts";
    expect(statSync(lifecycleCron).isFile()).toBe(true);
    expect(readFileSync(lifecycleCron, "utf8")).toMatch(/cronSecretOk/);
    expect(readFileSync(lifecycleCron, "utf8")).toMatch(/runLifecycleCycle/);
    expect(readFileSync("src/app/api/cron/[job]/route.ts", "utf8")).not.toMatch(/growth/i);
  });

  test("no GitHub Actions workflow is added or referenced for growth", () => {
    expect(walk("src/lib/growth").concat(walk("src/app/api/growth")).every((f) => !/github/i.test(readFileSync(f, "utf8")))).toBe(true);
  });
});
