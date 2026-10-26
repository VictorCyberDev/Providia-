import { expect, test } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * The Supabase store cannot be executed without a database behind PostgREST, so this checks it statically against the migrations:
 * every rpc() call names a real function with exactly the parameter names the SQL declares, and the migrations keep their security
 * posture (RLS on, no client writes, security definer pinned to a search_path, execute only for the service role).
 */
const root = join(__dirname, "../..");
const migrations = readdirSync(join(root, "supabase/migrations")).filter((f) => /^005[0-4]_/.test(f)).sort();
const sql = migrations.map((f) => readFileSync(join(root, "supabase/migrations", f), "utf8")).join("\n");
const store = readFileSync(join(root, "src/lib/learn/store-supabase.ts"), "utf8");

interface Fn { name: string; params: string[]; body: string; header: string }
function functions(): Fn[] {
  const out: Fn[] = [];
  const re = /create or replace function public\.(\w+)\(([^)]*)\)([\s\S]*?)(?=\ncreate or replace function|\nrevoke all on function|\n-- |$)/g;
  for (const m of sql.matchAll(re)) {
    const params = m[2]!.split(",").map((p) => p.trim().split(/\s+/)[0]!).filter((p) => p.startsWith("p_"));
    out.push({ name: m[1]!, params, body: m[3]!, header: m[0]!.slice(0, 600) });
  }
  return out;
}
const fns = functions();

test.describe("store <-> migration contract", () => {
  test("the migrations define the functions the store needs", () => {
    expect(fns.map((f) => f.name)).toEqual(expect.arrayContaining(["learn_register_course_version", "learn_enroll", "learn_record_checkpoint", "learn_touch", "learn_start_attempt", "learn_grade_attempt", "learn_verify_completion", "learn_complete_course", "learn_issue_certificate", "learn_set_certificate_consent", "learn_revoke_certificate", "learn_lookup_certificate"]));
  });

  test("every rpc() call uses a real function and exactly its parameter names", () => {
    const calls = [...store.matchAll(/rpc\("(\w+)",\s*\{([^}]*)\}/g)];
    expect(calls.length).toBeGreaterThanOrEqual(12);
    for (const c of calls) {
      const fn = fns.find((f) => f.name === c[1]);
      expect(fn, `${c[1]} exists in migrations`).toBeTruthy();
      const used = [...c[2]!.matchAll(/\b(p_\w+)\s*:/g)].map((m) => m[1]!).sort();
      const declared = [...fn!.params].sort();
      const required = declared.filter((p) => !new RegExp(`${p}\\s+\\w[\\w\\[\\]]*\\s+default`).test(fn!.header));
      expect(used, `${c[1]} params`).toEqual(expect.arrayContaining(required));
      for (const u of used) expect(declared, `${c[1]} has parameter ${u}`).toContain(u);
    }
  });

  test("table and column names the store selects exist in the migrations", () => {
    for (const t of ["learn_enrollments", "learn_lesson_progress", "learn_assessment_attempts", "learn_assessment_answers", "learn_course_certificates"]) {
      expect(sql, t).toContain(`create table if not exists public.${t}`);
      expect(store, t).toContain(`"${t}"`);
    }
    for (const col of ["last_answers", "best_score", "skill_scores", "item_ids", "completed_at", "name_public", "learner_name", "course_title"]) expect(sql, col).toContain(col);
  });
});

test.describe("migration security posture", () => {
  test("every new table has RLS enabled and revokes client access", () => {
    const tables = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]!);
    expect(tables.length).toBe(10);
    for (const t of tables) {
      expect(sql, `${t} RLS`).toMatch(new RegExp(`alter table public\\.${t} enable row level security`));
      expect(sql, `${t} revoke`).toMatch(new RegExp(`revoke all on [^;]*public\\.${t}[^;]* from public, anon, authenticated`));
    }
  });

  test("clients are only ever granted select, never insert, update or delete", () => {
    const grants = [...sql.matchAll(/grant ([^;]*?) on ([^;]*?) to ([^;]*);/gi)].filter((g) => !/function/i.test(g[0]));
    for (const g of grants) {
      if (/authenticated|anon/.test(g[3]!)) expect(g[1]!.trim().toLowerCase(), g[0]).toBe("select");
      expect(g[3]!, g[0]).not.toMatch(/\banon\b/);
    }
  });

  test("every security definer function pins search_path and is executable by the service role only", () => {
    const definers = fns.filter((f) => /security definer/.test(f.header) || /security definer/.test(f.body));
    expect(definers.length).toBeGreaterThanOrEqual(11);
    for (const f of definers) {
      expect(f.body + f.header, `${f.name} search_path`).toMatch(/set search_path = pg_catalog/);
      expect(sql, `${f.name} revoke`).toMatch(new RegExp(`revoke all on function public\\.${f.name}\\([^)]*\\) from public, anon, authenticated`));
      expect(sql, `${f.name} grant`).toMatch(new RegExp(`grant execute on function public\\.${f.name}\\([^)]*\\) to service_role`));
      expect(sql, `${f.name} not granted to clients`).not.toMatch(new RegExp(`grant execute on function public\\.${f.name}\\([^)]*\\) to [^;]*(authenticated|anon)`));
    }
  });

  test("migrations are additive: no drops outside rollback comments, rollback documented, foreign keys indexed", () => {
    for (const f of migrations) {
      const text = readFileSync(join(root, "supabase/migrations", f), "utf8");
      expect(text, f).toMatch(/Rollback:/);
      const code = text.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      expect(code, f).not.toMatch(/\bdrop table\b|\bdrop column\b|\btruncate\b|\bdelete from public\.learn_(?!rate_events)/i);
    }
    for (const idx of ["learn_enrollments_course", "learn_lesson_progress_course", "learn_learning_sessions_course", "learn_assessment_attempts_course", "learn_course_completions_attempt", "learn_course_certificates_course", "learn_certificate_revocations_cert", "learn_rate_events_lookup"]) expect(sql, idx).toContain(idx);
  });

  test("the answer key is never a column: the assessment tables store choices and correctness only", () => {
    const attempts = /create table if not exists public\.learn_assessment_attempts[\s\S]*?\n\);/.exec(sql)![0];
    const answers = /create table if not exists public\.learn_assessment_answers[\s\S]*?\n\);/.exec(sql)![0];
    for (const t of [attempts, answers]) expect(t).not.toMatch(/\banswer\b|explanation|correct_choice|answer_key/);
    expect(answers).toMatch(/choice smallint/);
  });
});
