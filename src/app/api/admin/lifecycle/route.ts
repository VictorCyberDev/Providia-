import { adminOnly, noStore } from "@/lib/admin-server";
import { commercialState, type PaymentFact } from "@/domain/commercial/entitlement";
import { mayMessage, segmentsOf, type Segment, type UserFacts } from "@/domain/growth/lifecycle";
import { listUsers } from "@/lib/growth-os/metrics";

export const dynamic = "force-dynamic";

const DAY = 86_400_000;
const LIFECYCLE_EMAIL_KEYS = new Set([
  "welcome",
  "launch_program_digest",
  "learn_return_d3",
  "learn_return_d7",
  "learn_recovery",
  "new_deadline",
]);

const isoMs = (v: unknown) => typeof v === "string" && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null;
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
 * Lifecycle segmentation and communication eligibility.
 * This route does not send mail. It is the canonical admin view used by the
 * lifecycle queue/worker: opt-outs are per user, cooldowns use actual prior
 * engagement mail, activation means a tracked value event within seven days
 * of signup, and recent product activity takes precedence over auth sign-in.
 */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const users = await listUsers(g.db);
  const [prof, pays, apps, enr, goals, ev, refs, opt, mail, state, learning] = await Promise.all([
    g.db.from("profiles").select("id, plan, plus_until, plus_source, paid_until").limit(20000),
    g.db.from("payments").select("user_id, status, amount_kobo, currency, paid_at, refunded_at").limit(20000),
    g.db.from("applications").select("user_id, status, created_at, updated_at").limit(20000),
    g.db.from("learn_enrollments").select("user_id, enrolled_at, last_seen_at").limit(20000),
    g.db.from("career_goals").select("user_id, created_at, updated_at").is("archived_at", null).limit(20000),
    g.db.from("plus_surface_events").select("user_id, event, at").not("user_id", "is", null).limit(50000),
    g.db.from("referral_attributions").select("referrer_id, activated_at").not("activated_at", "is", null).limit(20000),
    g.db.from("email_optouts").select("user_id, kind").limit(20000),
    g.db.from("email_log").select("user_id, key, sent_at").limit(50000),
    g.db.from("user_state").select("user_id, updated_at").limit(20000),
    g.db.from("learn_learning_sessions").select("user_id, started_at, last_active_at").limit(50000),
  ]);
  const profBy = new Map((prof.data ?? []).map((p) => [p.id as string, p]));
  const paysBy = new Map<string, PaymentFact[]>();
  for (const r of pays.data ?? []) paysBy.set(r.user_id as string, [...(paysBy.get(r.user_id as string) ?? []), r as PaymentFact]);

  const appBy = new Map<string, { total: number; incomplete: number }>();
  const activationAt = new Map<string, number>();
  const lastProductActivity = new Map<string, number>();
  for (const a of apps.data ?? []) {
    const id = a.user_id as string;
    const x = appBy.get(id) ?? { total: 0, incomplete: 0 };
    x.total++;
    if (a.status === "in-progress") x.incomplete++;
    appBy.set(id, x);
    putEarliest(activationAt, id, a.created_at);
    putLatest(lastProductActivity, id, a.updated_at ?? a.created_at);
  }
  const count = (rows: Array<{ user_id: unknown }> | null) => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(r.user_id as string, (m.get(r.user_id as string) ?? 0) + 1);
    return m;
  };
  const enrBy = count(enr.data);
  for (const r of enr.data ?? []) {
    putEarliest(activationAt, r.user_id as string, r.enrolled_at);
    putLatest(lastProductActivity, r.user_id as string, r.last_seen_at ?? r.enrolled_at);
  }
  const goalBy = count(goals.data);
  for (const r of goals.data ?? []) {
    putEarliest(activationAt, r.user_id as string, r.created_at);
    putLatest(lastProductActivity, r.user_id as string, r.updated_at ?? r.created_at);
  }

  const clicked = new Set((ev.data ?? []).filter((e) => e.event === "upgrade_clicked").map((e) => e.user_id as string));
  const started = new Set((ev.data ?? []).filter((e) => e.event === "checkout_started").map((e) => e.user_id as string));
  for (const r of ev.data ?? []) putLatest(lastProductActivity, r.user_id as string, r.at);
  for (const r of state.data ?? []) putLatest(lastProductActivity, r.user_id as string, r.updated_at);
  for (const r of learning.data ?? []) putLatest(lastProductActivity, r.user_id as string, r.last_active_at ?? r.started_at);

  const refBy = new Map<string, number>();
  for (const r of refs.data ?? []) refBy.set(r.referrer_id as string, (refBy.get(r.referrer_id as string) ?? 0) + 1);

  // Any recorded opt-out blocks engagement/lifecycle marketing. Transactional
  // security/payment email remains governed by its own sending code.
  const optedOut = new Set((opt.data ?? []).map((r) => r.user_id as string));
  const lastLifecycleMessage = new Map<string, number>();
  for (const r of mail.data ?? []) if (LIFECYCLE_EMAIL_KEYS.has(String(r.key))) putLatest(lastLifecycleMessage, r.user_id as string, r.sent_at);

  const totals: Partial<Record<Segment, number>> = {};
  const eligible: Partial<Record<Segment, number>> = {};
  const members: Partial<Record<Segment, string[]>> = {};
  for (const u of users) {
    const p = profBy.get(u.id);
    const pay = paysBy.get(u.id) ?? [];
    const c = commercialState(p ? { plan: p.plan as string | null, plus_until: p.plus_until as string | null, plus_source: p.plus_source as string | null, paid_until: p.paid_until as string | null } : null, pay);
    const a = appBy.get(u.id) ?? { total: 0, incomplete: 0 };
    const createdMs = Date.parse(u.created_at);
    const actMs = activationAt.get(u.id);
    const activatedWithin7d = actMs !== undefined && Number.isFinite(createdMs) && actMs >= createdMs && actMs <= createdMs + 7 * DAY;
    const productMs = lastProductActivity.get(u.id);
    const signInMs = isoMs(u.last_sign_in_at ?? null);
    const lastActiveMs = Math.max(productMs ?? 0, signInMs ?? 0);
    const lastMessageMs = lastLifecycleMessage.get(u.id);
    const facts: UserFacts = {
      createdAt: u.created_at,
      lastActiveAt: lastActiveMs > 0 ? new Date(lastActiveMs).toISOString() : null,
      activated: activatedWithin7d,
      applications: a,
      enrollments: enrBy.get(u.id) ?? 0,
      careerGoals: goalBy.get(u.id) ?? 0,
      accessPlan: c.accessPlan,
      formerPlus: c.entitlementStatus === "expired",
      plusClicked: clicked.has(u.id),
      checkoutStarted: started.has(u.id),
      paid: c.personallyPaid,
      activatedReferrals: refBy.get(u.id) ?? 0,
      marketingOptOut: optedOut.has(u.id),
      lastMessageAt: lastMessageMs ? new Date(lastMessageMs).toISOString() : null,
    };
    for (const s of segmentsOf(facts)) {
      totals[s] = (totals[s] ?? 0) + 1;
      if (mayMessage(facts)) eligible[s] = (eligible[s] ?? 0) + 1;
      (members[s] ??= []).length < 50 && members[s]!.push(u.id);
    }
  }
  return Response.json({
    total: users.length,
    optOuts: optedOut.size,
    segments: Object.entries(totals).map(([segment, n]) => ({
      segment,
      n,
      messageEligible: eligible[segment as Segment] ?? 0,
      sample: members[segment as Segment],
    })).sort((a, b) => (b.n as number) - (a.n as number)),
    note: "Counts are consent- and cooldown-aware. This view does not send messages.",
  }, { headers: noStore });
}
