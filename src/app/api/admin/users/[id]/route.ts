import { adminOnly, noStore } from "@/lib/admin-server";
import { commercialState, isRealActivePayer, type PaymentFact } from "@/domain/commercial/entitlement";
import { channelOfTouch } from "@/domain/attribution/touch";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";

/**
 * Admin: User 360 for one account. Read-only. Everything here comes from existing tables; anything Providia did not record
 * (for example how a legacy visitor arrived) is returned as null / "unknown", never guessed.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return Response.json({ reason: "bad-request" }, { status: 400 });
  const { data: au } = await g.db.auth.admin.getUserById(id);
  if (!au?.user) return Response.json({ reason: "not-found" }, { status: 404 });
  const u = au.user;
  const [prof, pays, apps, enr, goals, attr, outRefs, rewards, touch] = await Promise.all([
    g.db.from("profiles").select("full_name, country, level, course, institution, year_of_study, plan, plus_until, plus_source, paid_until, referral_code, referred_by, created_at").eq("id", id).maybeSingle(),
    g.db.from("payments").select("reference, provider, amount_kobo, currency, status, paid_at, created_at, months, starts_at, ends_at, refunded_at").eq("user_id", id).order("created_at", { ascending: false }).limit(50),
    g.db.from("applications").select("id, opportunity_id, status, updated_at, submitted_at").eq("user_id", id).order("updated_at", { ascending: false }).limit(50),
    g.db.from("learn_enrollments").select("slug, enrolled_at, last_seen_at").eq("user_id", id).order("enrolled_at", { ascending: false }).limit(50),
    g.db.from("career_goals").select("role_id, is_primary, created_at, archived_at").eq("user_id", id).order("created_at", { ascending: false }).limit(20),
    g.db.from("referral_attributions").select("referrer_id, channel, campaign, ambassador_id, status, signed_up_at, activated_at").eq("referred_id", id).maybeSingle(),
    g.db.from("referral_attributions").select("referred_id, status, signed_up_at, activated_at").eq("referrer_id", id).order("signed_up_at", { ascending: false }).limit(100),
    g.db.from("referral_rewards").select("activated_count, basis, granted_at").eq("referrer_id", id).order("granted_at", { ascending: false }).limit(20),
    g.db.from("signup_attribution").select("*").eq("user_id", id).maybeSingle(),
  ]);
  const p = prof.data;
  const payments = (pays.data ?? []) as Array<PaymentFact & Record<string, unknown>>;
  const c = commercialState(p ? { plan: p.plan as string | null, plus_until: p.plus_until as string | null, plus_source: p.plus_source as string | null, paid_until: p.paid_until as string | null } : null, payments);

  type Ev = { at: string; label: string };
  const timeline: Ev[] = [{ at: u.created_at, label: `Account created (${u.app_metadata?.provider ?? "email"})` }];
  if (touch.data?.first_at) timeline.push({ at: touch.data.first_at as string, label: `First visit: ${touch.data.first_source ?? touch.data.first_referrer_host ?? "referral"}${touch.data.first_campaign ? ` / ${touch.data.first_campaign}` : ""} → ${touch.data.first_landing ?? "/"}` });
  if (attr.data?.signed_up_at) timeline.push({ at: attr.data.signed_up_at as string, label: `Signup attributed to a referral${attr.data.channel ? ` via ${attr.data.channel}` : ""}` });
  if (attr.data?.activated_at) timeline.push({ at: attr.data.activated_at as string, label: "Referred signup counted as activated" });
  for (const e of enr.data ?? []) timeline.push({ at: e.enrolled_at as string, label: `Enrolled in course ${e.slug}` });
  for (const a of apps.data ?? []) timeline.push({ at: a.updated_at as string, label: `Application ${a.status}` });
  for (const gl of goals.data ?? []) timeline.push({ at: gl.created_at as string, label: `Career goal set: ${gl.role_id}` });
  for (const y of payments) {
    if (y.status === "success" && y.paid_at) timeline.push({ at: y.paid_at as string, label: `Payment verified (${y.currency ?? "NGN"} ${(Number(y.amount_kobo ?? 0) / 100).toLocaleString("en-GB")})` });
    if (y.refunded_at) timeline.push({ at: y.refunded_at as string, label: "Payment refunded" });
  }
  if (u.last_sign_in_at) timeline.push({ at: u.last_sign_in_at, label: "Last sign-in" });
  timeline.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  const referred = outRefs.data ?? [];
  return Response.json(
    {
      identity: {
        id,
        email: u.email ?? "",
        name: (p?.full_name as string) ?? "",
        country: (p?.country as string) ?? "",
        level: (p?.level as string) ?? "",
        course: (p?.course as string) ?? "",
        institution: (p?.institution as string) ?? "",
        method: u.app_metadata?.provider ?? "email",
        createdAt: u.created_at,
        lastSignIn: u.last_sign_in_at ?? null,
        admin: isConfirmedAdmin(u),
      },
      acquisition: {
        // Recorded touches (signup_attribution) and invite attribution. Accounts created before capture existed have neither: unknown on purpose.
        recorded: Boolean(attr.data || touch.data),
        firstTouch: touch.data ? { channel: channelOfTouch({ source: touch.data.first_source, medium: touch.data.first_medium, campaign: touch.data.first_campaign, ref: touch.data.first_ref, referrerHost: touch.data.first_referrer_host, landing: touch.data.first_landing ?? "/", at: touch.data.first_at ?? "" }), source: touch.data.first_source, medium: touch.data.first_medium, campaign: touch.data.first_campaign, referrerHost: touch.data.first_referrer_host, landing: touch.data.first_landing, at: touch.data.first_at } : null,
        lastTouch: touch.data ? { channel: channelOfTouch({ source: touch.data.last_source, medium: touch.data.last_medium, campaign: touch.data.last_campaign, ref: touch.data.last_ref, referrerHost: touch.data.last_referrer_host, landing: touch.data.last_landing ?? "/", at: touch.data.last_at ?? "" }), source: touch.data.last_source, medium: touch.data.last_medium, campaign: touch.data.last_campaign, referrerHost: touch.data.last_referrer_host, landing: touch.data.last_landing, at: touch.data.last_at } : null,
        channel: (attr.data?.channel as string) ?? null,
        campaign: (attr.data?.campaign as string) ?? null,
        referrerId: (attr.data?.referrer_id as string) ?? null,
        ambassadorId: (attr.data?.ambassador_id as string) ?? null,
        note: attr.data ? null : "No acquisition source was recorded for this account (legacy or direct). It is left unknown on purpose.",
      },
      commercial: { ...c, realActivePayer: isRealActivePayer(c), payments: payments.map((y) => ({ reference: y.reference, provider: y.provider, amountMinor: y.amount_kobo, currency: y.currency, status: y.status, paidAt: y.paid_at, refundedAt: y.refunded_at, startsAt: y.starts_at, endsAt: y.ends_at })) },
      activity: { applications: apps.data?.length ?? 0, enrollments: enr.data ?? [], careerGoals: (goals.data ?? []).filter((x) => !x.archived_at).length },
      referrals: { code: (p?.referral_code as string) ?? null, referredBy: (p?.referred_by as string) ?? null, signups: referred.length, activated: referred.filter((r) => r.activated_at).length, rewards: rewards.data ?? [] },
      timeline: timeline.slice(0, 60),
    },
    { headers: noStore },
  );
}
