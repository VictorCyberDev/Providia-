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

/** Activation, canonical: within 7 days of signup the person has a tracked application, a course enrolment or a career goal. */
export async function gather(db: SupabaseClient, now = new Date()) {
  const users = await listUsers(db);
  const [prof, pays, apps, enr, goals, att, refs, amb, creators, preds, leads, surf, fails, drafts, openActs, highActs, seats] = await Promise.all([
    db.from("profiles").select("id, country, plan, plus_until, plus_source, paid_until").limit(20000),
    db.from("payments").select("user_id, status, amount_kobo, currency, paid_at, refunded_at").limit(20000),
    db.from("applications").select("user_id").limit(20000),
    db.from("learn_enrollments").select("user_id").limit(20000),
    db.from("career_goals").select("user_id").is("archived_at", null).limit(20000),
    db.from("signup_attribution").select("user_id, signup_country_signal").limit(20000),
    db.from("referral_attributions").select("referred_id, signed_up_at").limit(20000),
    db.from("ambassadors").select("*", { count: "exact", head: true }),
    db.from("creators").select("country").limit(5000),
    db.from("growth_prospects").select("country, stage").limit(5000),
    db.from("lead_dossiers").select("*", { count: "exact", head: true }),
    db.from("plus_surface_events").select("surface, event").gte("at", new Date(now.getTime() - 30 * DAY).toISOString()).limit(50000),
    db.from("job_runs").select("*", { count: "exact", head: true }).eq("status", "failed").gte("started_at", new Date(now.getTime() - DAY).toISOString()),
    db.from("growth_prospects").select("*", { count: "exact", head: true }).eq("stage", "ready_for_review"),
    db.from("admin_actions").select("*", { count: "exact", head: true }).eq("status", "open"),
    db.from("admin_actions").select("*", { count: "exact", head: true }).eq("status", "open").eq("severity", "high"),
    db.from("sponsor_seats").select("*", { count: "exact", head: true }).eq("status", "active"),
  ]);
  const profBy = new Map((prof.data ?? []).map((p) => [p.id as string, p]));
  const paysBy = new Map<string, PaymentFact[]>();
  for (const r of pays.data ?? []) paysBy.set(r.user_id as string, [...(paysBy.get(r.user_id as string) ?? []), r as PaymentFact]);
  const engaged = new Set<string>([...(apps.data ?? []), ...(enr.data ?? []), ...(goals.data ?? [])].map((r) => r.user_id as string));
  const signal = new Map((att.data ?? []).map((a) => [a.user_id as string, a.signup_country_signal as string | null]));
  const since = (d: number) => now.getTime() - d * DAY;

  const rows = users.map((u) => {
    const p = profBy.get(u.id);
    const created = Date.parse(u.created_at);
    const c = commercialState(p ? { plan: p.plan as string | null, plus_until: p.plus_until as string | null, plus_source: p.plus_source as string | null, paid_until: p.paid_until as string | null } : null, paysBy.get(u.id) ?? [], now);
    const activated = engaged.has(u.id);
    const returned = Boolean(u.last_sign_in_at) && Date.parse(u.last_sign_in_at as string) - created > DAY;
    return { id: u.id, created, country: ((p?.country as string) || "").toUpperCase() || "unknown", signal: signal.get(u.id) ?? null, activated, returned, payer: isRealActivePayer(c), lastSeen: u.last_sign_in_at ? Date.parse(u.last_sign_in_at) : null };
  });

  const byCountry = new Map<string, MarketFacts>();
  const bump = (cc: string) => {
    if (!byCountry.has(cc)) byCountry.set(cc, { country: cc, users: 0, new7: 0, prev7: 0, activated: 0, returned: 0, plusClicks: 0, payers: 0, ambassadors: 0, creators: 0, organizations: 0, leads: 0 });
    return byCountry.get(cc)!;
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
  for (const c of creators.data ?? []) if (c.country) bump(c.country as string).creators++;
  for (const p of preds.data ?? []) if (p.country) { const m = bump(p.country as string); m.leads++; }

  const s7 = rows.filter((r) => r.created >= since(7)).length;
  const sPrev = rows.filter((r) => r.created >= since(14) && r.created < since(7)).length;
  const verified7 = (pays.data ?? []).filter((p) => p.status === "success" && !p.refunded_at && p.paid_at && Date.parse(p.paid_at as string) >= since(7));
  const rev: Record<string, number> = {};
  for (const p of verified7) rev[(p.currency as string) ?? "NGN"] = (rev[(p.currency as string) ?? "NGN"] ?? 0) + ((p.amount_kobo as number) ?? 0);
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
    growth: { signups24h: rows.filter((r) => r.created >= since(1)).length, signups7d: s7, signupsPrev7d: sPrev, activated7d: rows.filter((r) => r.created >= since(7) && r.activated).length, returning7d: rows.filter((r) => r.lastSeen && r.lastSeen >= since(7) && r.created < since(1)).length, referralSignups7d: (refs.data ?? []).filter((r) => r.signed_up_at && Date.parse(r.signed_up_at as string) >= since(7)).length },
    revenue: { verifiedPayments7d: verified7.length, revenueMinor7d: rev, refunds7d: (pays.data ?? []).filter((p) => p.refunded_at && Date.parse(p.refunded_at as string) >= since(7)).length, realActivePayers: rows.filter((r) => r.payer).length, sponsoredSeatsActive: seats.count ?? 0 },
    actions: { open: openActs.count ?? 0, high: highActs.count ?? 0, draftsAwaiting: drafts.count ?? 0, failedJobs24h: fails.count ?? 0 },
    markets: [...byCountry.values()].map((m) => ({ country: m.country, users: m.users, new7: m.new7, prev7: m.prev7 })),
    surfaces: [...surfaces.values()],
  };
  return { users: rows, markets: [...byCountry.values()], brief, ambassadorCount: amb.count ?? 0, leadDossiers: leads.count ?? 0 };
}
