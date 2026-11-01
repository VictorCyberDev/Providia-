import type { SupabaseClient } from "@supabase/supabase-js";
import { commercialState, type PaymentFact } from "@/domain/commercial/entitlement";
import { mayMessage, segmentsOf, type Segment, type UserFacts } from "@/domain/growth/lifecycle";
import { adminDb } from "@/lib/collector/db";
import { SITE_URL } from "@/lib/config";
import { emailButton, emailHtml, escapeHtml, sendEmail } from "@/lib/notify";
import { unsubscribeUrl } from "@/lib/reminders";

const DAY = 86_400_000;
const FROM = "Providia <reminders@providia.app>";
const OLD_LIFECYCLE_KEYS = new Set(["welcome", "launch_program_digest", "learn_return_d3", "learn_return_d7", "learn_recovery", "new_deadline"]);

const priority: Segment[] = [
  "CHECKOUT_ABANDONED",
  "APPLICATION_INCOMPLETE",
  "NEW_NOT_ACTIVATED",
  "ACTIVATED_NOT_RETURNED",
  "INACTIVE_30D",
  "INACTIVE_7D",
  "PLUS_CLICKED_NO_CHECKOUT",
  "FORMER_PLUS",
  "SAVED_NOT_PROGRESSING",
  "HIGH_INTENT_FREE",
  "AMBASSADOR_CANDIDATE",
  "REFERRAL_CANDIDATE",
];

const copy: Partial<Record<Segment, { subject: string; body: string; action: string; label: string }>> = {
  NEW_NOT_ACTIVATED: { subject: "Finish setting up Providia", body: "Complete the essentials in your profile so Providia can rank opportunities around your real situation instead of generic assumptions.", action: "/onboarding", label: "Finish my profile" },
  ACTIVATED_NOT_RETURNED: { subject: "Your next Providia step is ready", body: "You already completed a useful action. Come back for one focused session and move the strongest next step forward.", action: "/app", label: "Continue in Providia" },
  SAVED_NOT_PROGRESSING: { subject: "Turn a strong match into progress", body: "A saved opportunity only becomes valuable when the application moves. Open your application pipeline and remove one blocker today.", action: "/app/applications", label: "Open applications" },
  APPLICATION_INCOMPLETE: { subject: "Move one application forward", body: "You have an application in progress. Use your next session to complete one requirement rather than restarting your search.", action: "/app/applications", label: "Continue my application" },
  HIGH_INTENT_FREE: { subject: "You are already using Providia seriously", body: "Your recent activity shows real application intent. Review the Plus plan only if its additional workflow support is useful for what you are already doing.", action: "/app/plan", label: "Review Plus" },
  PLUS_CLICKED_NO_CHECKOUT: { subject: "Still considering Providia Plus?", body: "You looked at Plus but did not start checkout. Your account stays fully usable on Free; you can review the plan again whenever the upgrade is worth it for you.", action: "/app/plan", label: "Review the plan" },
  CHECKOUT_ABANDONED: { subject: "Your Providia Plus checkout is still available", body: "You started a Plus checkout but no successful payment was recorded. Nothing has been charged by Providia unless the payment provider confirms success.", action: "/app/plan", label: "Return to Plus" },
  FORMER_PLUS: { subject: "Your Providia Plus access has ended", body: "Your previous Plus term is no longer active. Your account and work remain available, and you can renew only when the paid features are useful again.", action: "/app/plan", label: "View my plan" },
  INACTIVE_7D: { subject: "A focused 10-minute return to Providia", body: "You do not need to restart. Open Providia, review what changed, and complete one high-leverage action in your current pipeline.", action: "/app", label: "See what matters now" },
  INACTIVE_30D: { subject: "Your Providia workspace is still here", body: "Your saved work remains available. Return when you are ready and Providia will help you re-establish the next practical step.", action: "/app", label: "Return to Providia" },
  REFERRAL_CANDIDATE: { subject: "Know someone who would benefit from Providia?", body: "You have been actively using Providia. If someone in your network is also pursuing opportunities, your referral link gives you a clean way to share it and track genuine activations.", action: "/app/invite", label: "Open my invite link" },
  AMBASSADOR_CANDIDATE: { subject: "You may be a fit for Providia Ambassadors", body: "Your recent activity suggests you may be able to help other students discover and act on opportunities. The ambassador programme is optional and has its own application and performance dashboard.", action: "/partners/ambassador", label: "View ambassador programme" },
};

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

export interface LifecycleMember {
  id: string;
  email: string | null;
  segments: Segment[];
  eligible: boolean;
  lastMessageAt: string | null;
}

export async function lifecycleSnapshot(db: SupabaseClient) {
  const users: Array<{ id: string; created_at: string; last_sign_in_at?: string | null; email?: string | null }> = [];
  for (let pg = 1; pg < 40; pg++) {
    const { data, error } = await db.auth.admin.listUsers({ page: pg, perPage: 1000 });
    if (error) throw error;
    users.push(...(data?.users ?? []));
    if ((data?.users.length ?? 0) < 1000) break;
  }

  const [prof, pays, apps, enr, goals, ev, refs, opt, mail, state, learning] = await Promise.all([
    db.from("profiles").select("id, plan, plus_until, plus_source, paid_until").limit(20000),
    db.from("payments").select("user_id, status, amount_kobo, currency, paid_at, refunded_at").limit(20000),
    db.from("applications").select("user_id, status, created_at, updated_at").limit(20000),
    db.from("learn_enrollments").select("user_id, enrolled_at, last_seen_at").limit(20000),
    db.from("career_goals").select("user_id, created_at, updated_at").is("archived_at", null).limit(20000),
    db.from("plus_surface_events").select("user_id, event, at").not("user_id", "is", null).limit(50000),
    db.from("referral_attributions").select("referrer_id, activated_at").not("activated_at", "is", null).limit(20000),
    db.from("email_optouts").select("user_id, kind").limit(20000),
    db.from("email_log").select("user_id, key, sent_at").limit(50000),
    db.from("user_state").select("user_id, updated_at").limit(20000),
    db.from("learn_learning_sessions").select("user_id, started_at, last_active_at").limit(50000),
  ]);
  for (const r of [prof, pays, apps, enr, goals, ev, refs, opt, mail, state, learning]) if (r.error) throw r.error;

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
  const optedOut = new Set((opt.data ?? []).map((r) => r.user_id as string));
  const lastLifecycleMessage = new Map<string, number>();
  for (const r of mail.data ?? []) {
    const key = String(r.key ?? "");
    if (OLD_LIFECYCLE_KEYS.has(key) || key.startsWith("lifecycle:")) putLatest(lastLifecycleMessage, r.user_id as string, r.sent_at);
  }

  const totals = new Map<Segment, number>();
  const eligible = new Map<Segment, number>();
  const samples = new Map<Segment, string[]>();
  const members: LifecycleMember[] = [];
  for (const u of users) {
    const p = profBy.get(u.id);
    const c = commercialState(p ? { plan: p.plan as string | null, plus_until: p.plus_until as string | null, plus_source: p.plus_source as string | null, paid_until: p.paid_until as string | null } : null, paysBy.get(u.id) ?? []);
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
    };
    const segments = segmentsOf(facts);
    const lastMessageAt = lastMessageMs ? new Date(lastMessageMs).toISOString() : null;
    const canSend = Boolean(u.email) && mayMessage(facts, lastMessageAt);
    members.push({ id: u.id, email: u.email ?? null, segments, eligible: canSend, lastMessageAt });
    for (const segment of segments) {
      totals.set(segment, (totals.get(segment) ?? 0) + 1);
      if (canSend) eligible.set(segment, (eligible.get(segment) ?? 0) + 1);
      const sample = samples.get(segment) ?? [];
      if (sample.length < 50) sample.push(u.id);
      samples.set(segment, sample);
    }
  }

  return {
    total: users.length,
    optOuts: optedOut.size,
    members,
    segments: [...totals.entries()].map(([segment, n]) => ({ segment, n, messageEligible: eligible.get(segment) ?? 0, sample: samples.get(segment) ?? [] })).sort((a, b) => b.n - a.n),
  };
}

const primarySegment = (segments: Segment[]) => priority.find((s) => segments.includes(s) && copy[s]) ?? null;

export async function enqueueLifecycleMessages(limit = 200) {
  const db = adminDb();
  const snapshot = await lifecycleSnapshot(db);
  const bucket = Math.floor(Date.now() / (3 * DAY));
  const rows = snapshot.members.flatMap((m) => {
    if (!m.eligible || !m.email) return [];
    const segment = primarySegment(m.segments);
    if (!segment) return [];
    const c = copy[segment]!;
    return [{
      user_id: m.id,
      recipient: m.email,
      lifecycle_segment: segment,
      subject: c.subject,
      body_text: c.body,
      action_path: c.action,
      idempotency_key: `lifecycle:${m.id}:${segment}:${bucket}`,
      due_at: new Date().toISOString(),
    }];
  }).slice(0, Math.max(1, Math.min(limit, 500)));
  if (!rows.length) return { considered: snapshot.members.length, queued: 0 };
  const { error } = await db.from("lifecycle_message_queue").upsert(rows, { onConflict: "idempotency_key", ignoreDuplicates: true });
  if (error) throw error;
  return { considered: snapshot.members.length, queued: rows.length };
}

export async function deliverLifecycleMessages(limit = 50) {
  const db = adminDb();
  const stale = new Date(Date.now() - 30 * 60_000).toISOString();
  await db.from("lifecycle_message_queue").update({ status: "queued", claimed_at: null, updated_at: new Date().toISOString() }).eq("status", "processing").lt("claimed_at", stale).lt("attempt_count", 5);
  const { data, error } = await db.rpc("claim_lifecycle_messages", { p_limit: Math.max(1, Math.min(limit, 100)) });
  if (error) throw error;
  const claimed = (data ?? []) as Array<{ id: string; user_id: string; recipient: string; lifecycle_segment: Segment; subject: string; body_text: string; action_path: string | null; attempt_count: number; max_attempts: number }>;
  if (!claimed.length) return { claimed: 0, sent: 0, failed: 0, cancelled: 0 };

  const ids = [...new Set(claimed.map((r) => r.user_id))];
  const { data: opt } = await db.from("email_optouts").select("user_id").in("user_id", ids);
  const optedOut = new Set((opt ?? []).map((r) => r.user_id as string));
  let sent = 0;
  let failed = 0;
  let cancelled = 0;
  for (const row of claimed) {
    if (optedOut.has(row.user_id)) {
      await db.from("lifecycle_message_queue").update({ status: "cancelled", last_error: "opted_out", updated_at: new Date().toISOString() }).eq("id", row.id);
      cancelled++;
      continue;
    }
    const action = row.action_path?.startsWith("/") ? `${SITE_URL}${row.action_path}` : SITE_URL;
    const unsub = unsubscribeUrl(row.user_id, "lifecycle");
    const ok = await sendEmail({
      from: FROM,
      to: row.recipient,
      subject: row.subject,
      html: emailHtml(row.subject, `<p style="margin:0 0 12px">${escapeHtml(row.body_text)}</p>${emailButton(action, copy[row.lifecycle_segment]?.label ?? "Open Providia")}`, `You are receiving this because lifecycle emails are enabled for your Providia account. <a href="${unsub}">Unsubscribe</a> · <a href="${SITE_URL}/app/me/notifications">Email settings</a>`),
      headers: { "List-Unsubscribe": `<${unsub.replace("/unsubscribe?", "/api/unsubscribe?")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    if (ok) {
      const at = new Date().toISOString();
      await Promise.all([
        db.from("lifecycle_message_queue").update({ status: "sent", sent_at: at, claimed_at: null, last_error: null, updated_at: at }).eq("id", row.id),
        db.from("email_log").insert({ user_id: row.user_id, key: `lifecycle:${row.lifecycle_segment}`, sent_at: at }),
      ]);
      sent++;
      continue;
    }
    const terminal = row.attempt_count >= row.max_attempts;
    const retryMinutes = Math.min(360, 15 * 2 ** Math.max(0, row.attempt_count - 1));
    await db.from("lifecycle_message_queue").update({
      status: terminal ? "failed" : "queued",
      claimed_at: null,
      last_error: "provider_send_failed",
      due_at: terminal ? new Date().toISOString() : new Date(Date.now() + retryMinutes * 60_000).toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", row.id);
    failed++;
  }
  return { claimed: claimed.length, sent, failed, cancelled };
}

export async function runLifecycleCycle() {
  const enqueue = await enqueueLifecycleMessages();
  const delivery = await deliverLifecycleMessages();
  return { enqueue, delivery };
}
