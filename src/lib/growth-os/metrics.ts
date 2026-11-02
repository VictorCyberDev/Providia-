import type { SupabaseClient } from "@supabase/supabase-js";
import { commercialState, isRealActivePayer, type PaymentFact } from "@/domain/commercial/entitlement";
import type { BriefInput } from "@/domain/growth/brief";
import type { MarketFacts } from "@/domain/growth/markets";

const DAY = 86_400_000;

export interface UserRow { id: string; createdAt: string; lastSignIn: string | null; country: string }
export async function listUsers(db: SupabaseClient): Promise<Array<{ id: string; created_at: string; last_sign_in_at?: string | null }>> {
  const out: Array<{ id: string; created_at: string; last_sign_in_at?: string | null }> = [];
  for (let pg = 1; pg < 40; pg++) {
    const { data } = await db.auth.admin.listUsers({ page: pg, perPage: 1000 });
    out.push(...(data?.users ?? []));
    if ((data?.users.length ?? 0) < 1000) break;
  }
  return out;
}

const isoMs = (v: unknown): number | null => typeof v === "string" && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null;
const cc = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const x = v.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(x) ? x : null;
};
const putEarliest = (m: Map<string, number>, id: string, at: unknown) => {
  const ms = isoMs(at);
  if (ms === null) return;
  const old = m.get(id);
  if (old === undefined || ms < old) m.set(id, ms);
};
const putLatest = (m: Map<string, number>, id: string, at: unknown) => {
  const ms = isoMs(at);
  if (ms === null) return;
  const old = m.get(id);
  if (old === undefined || ms > old) m.set(id, ms);
};

/**
 * Canonical growth facts.
 * - activation = first tracked value event within seven days of signup;
 * - activity = latest known product event or auth sign-in, whichever is newer;
 * - market = declared country first, then signup edge signal, otherwise unknown.
 * Signal-derived markets remain labelled on each user row and never overwrite the profile.
 */
export async function gather(db: SupabaseClient, now = new Date()) {
  const users = await listUsers(db);
  const [prof, pays, apps, enr, goals, att, refs, amb, creators, preds, leads, surf, fails, drafts, openActs, highActs, seats, orgs, state, learning] = await Promise.all([
    db.from("profiles").select("id, country, plan, plus_until, plus_source, paid_until").limit(20000),
    db.from("payments").select("user_id, status, amount_kobo, amount_minor, currency, paid_at, refunded_at").limit(20000),
    db.from("applications").select("user_id, created_at, updated_at").limit(20000),
    db.from("learn_enrollments").select("user_id, enrolled_at, last_seen_at").limit(20000),
    db.from("career_goals").select("user_id, created_at, updated_at").is("archived_at", null).limit(20000),
    db.from("signup_attribution").select("user_id, signup_country_signal").limit(20000),
    db.from("referral_attributions").select("referred_id, signed_up_at").limit(20000),
    db.from("ambassadors").select("user_id, country, status").limit(10000),
    db.from("creators").select("country, status").limit(5000),
    db.from("growth_prospects").select("country, stage").limit(5000),
    db.from("lead_dossiers").select("*", { count: "exact", head: true }),
    db.from("plus_surface_events").select("user_id, surface, event, at").gte("at", new Date(now.getTime() - 30 * DAY).toISOString()).limit(50000),
    db.from("job_runs").select("*", { count: "exact", head: true }).eq("status", "failed").gte("started_at", new Date(now.getTime() - DAY).toISOString()),
    db.from("growth_prospects").select("*", { count: "exact", head: true }).eq("stage", "ready_for_review"),
    db.from("admin_actions").select("*", { count: "exact", head: true }).eq("status", "open"),
    db.from("admin_actions").select("*", { count: "exact", head: true }).eq("status", "open").eq("severity", "high"),
    db.from("sponsor_seats").select("*", { count: "exact", head: true }).eq("status", "active"),
    db.from("sponsor_orgs").select("country").limit(5000),
    db.from("user_state").select("user_id, updated_at").limit(20000),
    db.from("learn_learning_sessions").select("user_id, started_at, last_active_at").limit(50000),
  ]);
  const profBy = new Map((prof.data ?? []).map((p) => [p.id as string, p]));
  const paysBy = new Map<string, PaymentFact[]>();
  for (const r of pays.data ?? []) paysBy.set(r.user_id as string, [...(paysBy.get(r.user_id as string) ?? []), r as PaymentFact]);
  const signal = new Map((att.data ?? []).map((a) => [a.user_id as string, cc(a.signup_country_signal)]));
  const since = (d: number) => now.getTime() - d * DAY;

  const activationAt = new Map<string, number>();
  const productActivity = new Map<string, number>();
  for (const r of apps.data ?? []) {
    putEarliest(activationAt, r.user_id as string, r.created_at);
    putLatest(productActivity, r.user_id as string, r.updated_at ?? r.created_at);
  }
  for (const r of enr.data ?? []) {
    putEarliest(activationAt, r.user_id as string, r.enrolled_at);
    putLatest(productActivity, r.user_id as string, r.last_seen_at ?? r.enrolled_at);
  }
  for (const r of goals.data ?? []) {
    putEarliest(activationAt, r.user_id as string, r.created_at);
    putLatest(productActivity, r.user_id as string, r.updated_at ?? r.created_at);
  }
  for (const r of surf.data ?? []) if (r.user_id) putLatest(productActivity, r.user_id as string, r.at);
  for (const r of state.data ?? []) putLatest(productActivity, r.user_id as string, r.updated_at);
  for (const r of learning.data ?? []) putLatest(productActivity, r.user_id as string, r.last_active_at ?? r.started_at);

  const rows = users.map((u) => {
    const p = profBy.get(u.id);
    const created = Date.parse(u.created_at);
    const c = commercialState(p ? { plan: p.plan as string | null, plus_until: p.plus_until as string | null, plus_source: p.plus_source as string | null, paid_until: p.paid_until as string | null } : null, paysBy.get(u.id) ?? [], now);
    const declaredCountry = cc(p?.country);
    const signupSignal = signal.get(u.id) ?? null;
    const country = declaredCountry ?? signupSignal ?? "unknown";
    const countrySource = declaredCountry ? "declared" as const : signupSignal ? "signup_signal" as const : "unknown" as const;
    const act = activationAt.get(u.id);
    const activated = act !== undefined && Number.isFinite(created) && act >= created && act <= created + 7 * DAY;
    const authSeen = isoMs(u.last_sign_in_at ?? null) ?? 0;
    const productSeen = productActivity.get(u.id) ?? 0;
    const lastSeen = Math.max(authSeen, productSeen) || null;
    const returned = Boolean(lastSeen) && (lastSeen as number) - created > DAY;
    return { id: u.id, created, declaredCountry, signal: signupSignal, country, countrySource, activationAt: act ?? null, activated, returned, payer: isRealActivePayer(c), lastSeen };
  });
  const rowById = new Map(rows.map((r) => [r.id, r]));

  const byCountry = new Map<string, MarketFacts>();
  const bump = (raw: string) => {
    const key = cc(raw) ?? (raw === "unknown" ? "unknown" : raw.toUpperCase());
    if (!byCountry.has(key)) byCountry.set(key, { country: key, users: 0, new7: 0, prev7: 0, activated: 0, returned: 0, plusClicks: 0, payers: 0, ambassadors: 0, creators: 0, organizations: 0, leads: 0 });
    return byCountry.get(key)!;
  };
  for (const r of rows) {
    const m = bump(r.country);
    m.users++;
    if (r.created >= since(7)) m.new7++;
    else if (r.created >= since(14)) m.prev7++;
    if (r.activated) m.activated++;
    if (r.returned) m.returned++;
    if (r.payer) m.payers++;
  }
  for (const a of amb.data ?? []) {
    if (!a.country || !["approved", "active"].includes(String(a.status))) continue;
    bump(a.country as string).ambassadors++;
  }
  for (const c of creators.data ?? []) if (c.country && String(c.status) !== "rejected") bump(c.country as string).creators++;
  for (const p of preds.data ?? []) if (p.country) bump(p.country as string).leads++;
  for (const o of orgs.data ?? []) if (o.country) bump(o.country as string).organizations++;
  for (const e of surf.data ?? []) {
    if (e.event !== "upgrade_clicked" || !e.user_id) continue;
    const r = rowById.get(e.user_id as string);
    if (r) bump(r.country).plusClicks++;
  }

  const s7 = rows.filter((r) => r.created >= since(7)).length;
  const sPrev = rows.filter((r) => r.created >= since(14) && r.created < since(7)).length;
  const verified7 = (pays.data ?? []).filter((p) => p.status === "success" && !p.refunded_at && p.paid_at && Date.parse(p.paid_at as string) >= since(7));
  const rev: Record<string, number> = {};
  for (const p of verified7) {
    const currency = (p.currency as string) ?? "NGN";
    rev[currency] = (rev[currency] ?? 0) + Number(p.amount_minor ?? p.amount_kobo ?? 0);
  }
  const surfaces = new Map<string, { surface: string; impressions: number; clicks: number; paid: number }>();
  for (const e of surf.data ?? []) {
    const s = surfaces.get(e.surface as string) ?? { surface: e.surface as string, impressions: 0, clicks: 0, paid: 0 };
    if (e.event === "upgrade_impression") s.impressions++;
    if (e.event === "upgrade_clicked") s.clicks++;
    if (e.event === "payment_verified") s.paid++;
    surfaces.set(e.surface as string, s);
  }
  const brief: BriefInput = {
    asOf: now.toISOString(),
    growth: {
      signups24h: rows.filter((r) => r.created >= since(1)).length,
      signups7d: s7,
      signupsPrev7d: sPrev,
      activated7d: rows.filter((r) => r.created >= since(7) && r.activated).length,
      returning7d: rows.filter((r) => r.lastSeen && r.lastSeen >= since(7) && r.created < since(1)).length,
      referralSignups7d: (refs.data ?? []).filter((r) => r.signed_up_at && Date.parse(r.signed_up_at as string) >= since(7)).length,
    },
    revenue: {
      verifiedPayments7d: verified7.length,
      revenueMinor7d: rev,
      refunds7d: (pays.data ?? []).filter((p) => p.refunded_at && Date.parse(p.refunded_at as string) >= since(7)).length,
      realActivePayers: rows.filter((r) => r.payer).length,
      sponsoredSeatsActive: seats.count ?? 0,
    },
    actions: { open: openActs.count ?? 0, high: highActs.count ?? 0, draftsAwaiting: drafts.count ?? 0, failedJobs24h: fails.count ?? 0 },
    markets: [...byCountry.values()].map((m) => ({ country: m.country, users: m.users, new7: m.new7, prev7: m.prev7 })),
    surfaces: [...surfaces.values()],
  };
  return {
    users: rows,
    markets: [...byCountry.values()],
    brief,
    ambassadorCount: (amb.data ?? []).length,
    leadDossiers: leads.count ?? 0,
    marketCountrySources: {
      declared: rows.filter((r) => r.countrySource === "declared").length,
      signupSignal: rows.filter((r) => r.countrySource === "signup_signal").length,
      unknown: rows.filter((r) => r.countrySource === "unknown").length,
    },
  };
}
