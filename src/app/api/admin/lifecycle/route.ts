import { adminOnly, noStore } from "@/lib/admin-server";
import { commercialState, type PaymentFact } from "@/domain/commercial/entitlement";
import { segmentsOf, type Segment, type UserFacts } from "@/domain/growth/lifecycle";
import { listUsers } from "@/lib/growth-os/metrics";

export const dynamic = "force-dynamic";

/** Lifecycle segments across all users (counts), with opt-out and cooldown awareness. Nothing is sent from here: this only measures who belongs where. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const users = await listUsers(g.db);
  const [prof, pays, apps, enr, goals, ev, refs, opt] = await Promise.all([
    g.db.from("profiles").select("id, plan, plus_until, plus_source, paid_until").limit(20000),
    g.db.from("payments").select("user_id, status, amount_kobo, currency, paid_at, refunded_at").limit(20000),
    g.db.from("applications").select("user_id, status").limit(20000),
    g.db.from("learn_enrollments").select("user_id").limit(20000),
    g.db.from("career_goals").select("user_id").is("archived_at", null).limit(20000),
    g.db.from("plus_surface_events").select("user_id, event").not("user_id", "is", null).limit(50000),
    g.db.from("referral_attributions").select("referrer_id, activated_at").not("activated_at", "is", null).limit(20000),
    g.db.from("email_optouts").select("*", { count: "exact", head: true }),
  ]);
  const profBy = new Map((prof.data ?? []).map((p) => [p.id as string, p]));
  const paysBy = new Map<string, PaymentFact[]>();
  for (const r of pays.data ?? []) paysBy.set(r.user_id as string, [...(paysBy.get(r.user_id as string) ?? []), r as PaymentFact]);
  const appBy = new Map<string, { total: number; incomplete: number }>();
  for (const a of apps.data ?? []) {
    const x = appBy.get(a.user_id as string) ?? { total: 0, incomplete: 0 };
    x.total++;
    if (a.status === "in-progress") x.incomplete++;
    appBy.set(a.user_id as string, x);
  }
  const count = (rows: Array<{ user_id: unknown }> | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(r.user_id as string, (m.get(r.user_id as string) ?? 0) + 1);
    return m;
  };
  const enrBy = count(enr.data);
  const goalBy = count(goals.data);
  const clicked = new Set((ev.data ?? []).filter((e) => e.event === "upgrade_clicked").map((e) => e.user_id as string));
  const started = new Set((ev.data ?? []).filter((e) => e.event === "checkout_started").map((e) => e.user_id as string));
  const refBy = new Map<string, number>();
  for (const r of refs.data ?? []) refBy.set(r.referrer_id as string, (refBy.get(r.referrer_id as string) ?? 0) + 1);

  const totals: Partial<Record<Segment, number>> = {};
  const members: Partial<Record<Segment, string[]>> = {};
  for (const u of users) {
    const p = profBy.get(u.id);
    const pay = paysBy.get(u.id) ?? [];
    const c = commercialState(p ? { plan: p.plan as string | null, plus_until: p.plus_until as string | null, plus_source: p.plus_source as string | null, paid_until: p.paid_until as string | null } : null, pay);
    const a = appBy.get(u.id) ?? { total: 0, incomplete: 0 };
    const facts: UserFacts = {
      createdAt: u.created_at, lastActiveAt: u.last_sign_in_at ?? null,
      activated: a.total > 0 || (enrBy.get(u.id) ?? 0) > 0 || (goalBy.get(u.id) ?? 0) > 0,
      applications: a, enrollments: enrBy.get(u.id) ?? 0, careerGoals: goalBy.get(u.id) ?? 0,
      accessPlan: c.accessPlan, formerPlus: c.entitlementStatus === "expired", plusClicked: clicked.has(u.id), checkoutStarted: started.has(u.id), paid: c.personallyPaid,
      activatedReferrals: refBy.get(u.id) ?? 0, marketingOptOut: false,
    };
    for (const s of segmentsOf(facts)) {
      totals[s] = (totals[s] ?? 0) + 1;
      (members[s] ??= []).length < 50 && members[s]!.push(u.id);
    }
  }
  return Response.json({ total: users.length, optOuts: opt.count ?? 0, segments: Object.entries(totals).map(([segment, n]) => ({ segment, n, sample: members[segment as Segment] })).sort((a, b) => (b.n as number) - (a.n as number)), note: "Counts only. Messages are not sent from this view." }, { headers: noStore });
}
