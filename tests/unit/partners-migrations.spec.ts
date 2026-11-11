import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ALL_PARTNERS_RPC, AMBASSADOR_RPC, OUTREACH_RPC, REFERRAL_RPC, WIDGET_ADMIN_RPC, WIDGET_RPC } from "../../src/lib/partners/rpc";

const FILES = readdirSync("supabase/migrations").filter((f) => /^007[5-9]_/.test(f)).sort();
const raw = FILES.map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
const code = raw.replace(/--[^\n]*/g, "");
// Later additive migrations that redefine or add functions of this workstream (security review PUB-01: 0110 outreach send claim). Used only to
// know which functions exist and that each is revoked from clients and granted to service_role; the table and range checks above stay on 0075-0079.
const LATER = ["0110_outreach_send_claim.sql", "0138_ambassador_notifications_and_review.sql", "0139_ambassador_operations.sql"];
const fnCode = [raw, ...LATER.map((f) => readFileSync(`supabase/migrations/${f}`, "utf8"))].join("\n").replace(/--[^\n]*/g, "");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** name -> full definition text for every function this workstream creates */
function functions(): Map<string, string> {
  const out = new Map<string, string>();
  const re = /create or replace function public\.(\w+)\(([^)]*)\)[\s\S]*?(?:\$\$\s*;|\$function\$\s*;)/g;
  for (const m of fnCode.matchAll(re)) out.set(m[1]!, m[0]);
  return out;
}

test.describe("migrations 0075-0079: shape and safety", () => {
  test("only the assigned range is used, each file is named, additive and carries a rollback note", () => {
    expect(FILES).toEqual(["0075_referral_attribution.sql", "0076_referral_value_shares.sql", "0077_campus_ambassadors.sql", "0078_partner_outreach_controls.sql", "0079_embed_partner_keys.sql"]);
    for (const f of FILES) {
      const t = readFileSync(`supabase/migrations/${f}`, "utf8");
      expect(t, f).toMatch(/Rollback/);
      expect(t.replace(/--[^\n]*/g, ""), f).not.toMatch(/\bdrop (table|column|schema)\b|\btruncate\b|\bdelete from public\./i);
    }
  });

  test("every new table has row level security enabled and client access revoked", () => {
    const tables = [...code.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]!);
    expect(tables.sort()).toEqual([
      "ambassador_campaigns", "ambassador_resource_versions", "ambassador_resources", "ambassador_status_log", "ambassadors", "partner_suppressions", "referral_attributions", "referral_funnel_events",
      "referral_link_visits", "referral_links", "referral_rewards", "referral_shares", "widget_daily_counts", "widget_partner_keys",
    ]);
    const rls = new Set<string>(), revoked = new Set<string>();
    for (const m of code.matchAll(/alter table public\.(\w+) enable row level security/g)) rls.add(m[1]!);
    for (const m of code.matchAll(/revoke all on table ((?:public\.\w+(?:, )?)+) from public, anon, authenticated/g)) for (const t of m[1]!.matchAll(/public\.(\w+)/g)) revoked.add(t[1]!);
    // loops of the form: for t in select unnest(array['a','b']) loop execute format('alter table public.%I enable row level security', t) ...
    for (const m of code.matchAll(/unnest\(array\[([^\]]*)\]\) loop([\s\S]*?)end loop/g)) {
      const names = [...m[1]!.matchAll(/'(\w+)'/g)].map((x) => x[1]!);
      if (/enable row level security/.test(m[2]!)) names.forEach((n) => rls.add(n));
      if (/revoke all on table public\.%I from public, anon, authenticated/.test(m[2]!)) names.forEach((n) => revoked.add(n));
    }
    for (const t of tables) {
      expect(rls.has(t), `${t} RLS`).toBe(true);
      expect(revoked.has(t), `${t} revoke`).toBe(true);
    }
    // the loops list every table they cover
    for (const t of ["referral_links", "referral_link_visits", "referral_attributions", "referral_funnel_events", "referral_rewards", "ambassadors", "ambassador_status_log", "ambassador_campaigns", "ambassador_resources", "ambassador_resource_versions"]) expect(code, t).toContain(`'${t}'`);
  });

  test("clients get SELECT on exactly three kinds of own-row data and nothing else; no policy for anon; no client write grant anywhere", () => {
    const grants = [...code.matchAll(/grant ([^;]*?) on (?:table )?public\.(\w+)[^;]* to ([a-z_, ]+);/gi)].map((m) => ({ priv: m[1]!.toLowerCase(), table: m[2]!, to: m[3]!.toLowerCase() }));
    const toClients = grants.filter((g) => /anon|authenticated/.test(g.to));
    expect(toClients.map((g) => g.table).sort()).toEqual(["ambassadors", "referral_links", "referral_shares"]);
    for (const g of toClients) {
      expect(g.priv, g.table).toMatch(/^select/);
      expect(g.to).toBe("authenticated");
    }
    expect(toClients.find((g) => g.table === "referral_shares")!.priv).not.toMatch(/payload/); // the stored payload is not client-readable
    expect(toClients.find((g) => g.table === "ambassadors")!.priv).not.toMatch(/motivation|note|decided_by/);
    const policies = [...code.matchAll(/create policy "([^"]+)" on public\.(\w+) for (\w+) to (\w+) using \(auth\.uid\(\) = (\w+)\)/g)];
    expect(policies.map((m) => `${m[2]}:${m[3]}:${m[4]}:${m[5]}`).sort()).toEqual(["ambassadors:select:authenticated:user_id", "referral_links:select:authenticated:owner_id", "referral_shares:select:authenticated:owner_id"]);
    expect(code).not.toMatch(/create policy[^;]*\bto (anon|public)\b/i);
    expect(code).not.toMatch(/grant (all|insert|update|delete)[^;]* to (anon|authenticated|public)/i);
  });

  test("every function is revoked from clients and granted to service_role, except the two private triggers' helpers", () => {
    const fns = functions();
    expect(fns.size).toBeGreaterThan(30);
    const triggerFns = new Set(["growth_outreach_gate", "growth_outreach_after", "ambassador_status_guard", "ambassador_resource_version_guard", "ambassador_fill_identity", "ambassador_notify_on_change", "ambassador_commission_policy_guard", "ambassador_first_mission_notify", "ambassador_mission_verified_notify", "ambassador_rank_check_attribution", "ambassador_commission_notify", "ambassador_payout_notify", "ambassador_ledger_payout_guard"]);
    const pureHelpers = new Set(["referral_payload_keys_ok", "widget_origins_ok"]);
    for (const [name] of fns) {
      if (pureHelpers.has(name)) continue;
      if (name === "handle_new_user" || name === "claim_referral" || name === "confirm_referral" || name === "my_referral_progress") continue; // replaced existing functions, grants handled below
      const revoked = new RegExp(`revoke all on function public\\.${name}\\(`).test(fnCode);
      expect(revoked, `${name} revoke`).toBe(true);
      if (!triggerFns.has(name)) expect(new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to [^;]*service_role`).test(fnCode), `${name} grant service_role`).toBe(true);
    }
    // the replaced existing functions keep their original client privileges
    expect(code).toMatch(/revoke all on function public\.claim_referral\(text\) from public, anon;\s*grant execute on function public\.claim_referral\(text\) to authenticated;/);
    expect(code).toMatch(/revoke all on function public\.my_referral_progress\(\) from public, anon;\s*grant execute on function public\.my_referral_progress\(\) to authenticated;/);
    expect(code).toMatch(/revoke all on function public\.confirm_referral\(uuid\) from public, anon, authenticated;/);
    expect(code).toMatch(/revoke all on function public\.handle_new_user\(\) from public, anon, authenticated;/);
    // no function is ever granted to anon or public
    expect(code).not.toMatch(/grant execute on function[^;]* to [^;]*\b(anon|public)\b/i);
  });

  test("every SECURITY DEFINER function pins its search_path", () => {
    for (const [name, def] of functions()) if (/security definer/i.test(def)) expect(def, name).toMatch(/set search_path = (public|public, pg_temp)\b/);
  });

  test("the operator role gets no table privilege from this workstream, only execute on the three gate helpers", () => {
    const toOwner = [...code.matchAll(/grant ([^;]*?) to ([^;]*growth_owner[^;]*);/gi)];
    for (const m of toOwner) expect(m[1], m[0]).toMatch(/execute on function/i);
    const fnNames = toOwner.map((m) => /function public\.(\w+)/.exec(m[1]!)![1]);
    expect(fnNames.sort()).toEqual(["growth_outreach_gate", "partners_outreach_blockers"]);
    expect(code).not.toMatch(/grant (select|insert|update|delete|all)[^;]* on [^;]* to [^;]*growth_owner/i);
  });

  test("this workstream writes only its own tables, the additive growth_* extension and the one referral reward grant", () => {
    const own = /^(referral_|ambassador|partner_suppressions|widget_|growth_partners|growth_outreach|private\.settings|referrals|profiles)/;
    const offenders: string[] = [];
    for (const m of code.matchAll(/\b(insert into|update(?=[ \t]+(?:public\.)?\w+[ \t]+set\b)|delete from)[ \t]+(?:only[ \t]+)?((?:public\.)?[\w.]+)/gi)) {
      const t = m[2]!.replace(/^public\./, "");
      if (t === "set" || own.test(t) || own.test(m[2]!)) continue;
      offenders.push(m[0]);
    }
    expect(offenders).toEqual([]);
    // it never touches payments, subscriptions, billing, evidence, certificates, opportunity truth or auth
    expect(code).not.toMatch(/insert into (public\.)?(payments|subscriptions|billing\w*|learner_evidence|learn_\w+|opportunity_\w+|collected_opportunities|source_\w+|provider_\w+)\b/i);
    expect(code).not.toMatch(/update (public\.)?(payments|subscriptions|billing\w*|learner_evidence|learn_\w+|opportunity_\w+|collected_opportunities|source_\w+|provider_\w+)\b/i);
    expect(code).not.toMatch(/delete from (public\.)?(payments|subscriptions|learner_evidence|learn_\w+|opportunity_\w+|source_\w+|provider_\w+)\b/i);
    // the only profile write is the reward, and only inside the reward function
    const profileWrites = [...code.matchAll(/update public\.profiles set ([^;]*);/g)].map((m) => m[1]!.slice(0, 60));
    expect(profileWrites.filter((w) => /plan = 'plus'/.test(w))).toHaveLength(1);
    expect(profileWrites.filter((w) => /referred_by/.test(w))).toHaveLength(1);
    expect(profileWrites).toHaveLength(2);
  });

  test("provider data is read, never written: verification stays an editorial decision", () => {
    expect(code).not.toMatch(/(insert into|update|delete from) public\.(provider_domains|provider_contacts|opportunity_providers)/i);
  });

  test("foreign keys are indexed (the migration contract)", () => {
    for (const idx of ["referral_links_owner", "referral_attributions_referrer", "referral_funnel_events_referrer", "ambassador_status_log_ambassador", "widget_partner_keys_partner", "growth_outreach_contact", "referral_shares_owner", "growth_partners_one_per_provider"]) expect(code, idx).toContain(idx);
  });
});

test.describe("database door: the RPC allowlist and the SQL agree", () => {
  // Every function any migration creates (later migrations replaced or added some of the allowlisted ones, e.g. ambassador_apply_v3 in 0137).
  const defined = new Set(readdirSync("supabase/migrations").flatMap((f) => [...readFileSync(`supabase/migrations/${f}`, "utf8").matchAll(/create or replace function public\.(\w+)\(/g)].map((m) => m[1]!)));

  test("every allowlisted function exists in the migrations, and no allowlist overlaps the growth operator's", () => {
    for (const fn of ALL_PARTNERS_RPC) expect(defined.has(fn), fn).toBe(true);
    expect(new Set(ALL_PARTNERS_RPC).size).toBe(ALL_PARTNERS_RPC.length);
    expect(WIDGET_RPC.length + WIDGET_ADMIN_RPC.length + REFERRAL_RPC.length + AMBASSADOR_RPC.length + OUTREACH_RPC.length).toBe(ALL_PARTNERS_RPC.length);
    for (const fn of ALL_PARTNERS_RPC) expect(fn.startsWith("growth_api_"), fn).toBe(false);
  });

  test("every RPC the M23/M24 code calls is on the allowlist", () => {
    const files = [...walk("src/lib/partners"), ...walk("src/lib/referral"), ...walk("src/lib/widgets"), ...walk("src/app/api/partners"), ...walk("src/app/api/embed"), ...walk("src/app/join")].filter((f) => /\.tsx?$/.test(f));
    const used = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/\b(?:call(?:<[^>]*>)?\(\s*\w+(?:\([^)]*\))?\s*,|rpc\()\s*"([a-z_]+)"/g)) used.add(m[1]!);
    expect(used.size).toBeGreaterThan(20);
    for (const fn of used) expect((ALL_PARTNERS_RPC as readonly string[]).includes(fn), fn).toBe(true);
  });

  test("none of this code touches a table directly or imports payments, billing, evidence or growth write modules", () => {
    const files = [...walk("src/lib/partners"), ...walk("src/lib/referral"), ...walk("src/lib/widgets"), ...walk("src/domain/partners")].filter((f) => /\.tsx?$/.test(f));
    for (const f of files) {
      const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
      expect(src, f).not.toMatch(/\.from\(\s*["'`]|paystack|lib\/payments|api\/pay|billing\//);
      expect(src, f).not.toMatch(/from "@\/lib\/growth\/(verbs|handler|scoring|sensing)"/);
    }
    // evidence is only READ (loadEvidence) for the readiness band; nothing here can record evidence
    const all = files.map((f) => readFileSync(f, "utf8")).join("\n");
    expect(all).not.toMatch(/recordEvidence|record_learner_evidence|declare_skill/);
  });
});
