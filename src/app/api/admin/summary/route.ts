import { adminOnly, daysAgo, noStore } from "@/lib/admin-server";
import { channelOfTouch } from "@/domain/attribution/touch";
import { commercialState, isRealActivePayer, type PaymentFact } from "@/domain/commercial/entitlement";

/** Admin overview figures, all live from Supabase: people, Plus, usage, messages, collector and errors. */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const db = g.db;
  const today = new Date().toISOString().slice(0, 10);
  const month = `${today.slice(0, 7)}-01`;

  const users: Array<{ created_at: string; last_sign_in_at?: string | null }> = [];
  for (let page = 1; page < 20; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    users.push(...(data?.users ?? []));
    if ((data?.users.length ?? 0) < 1000) break;
  }
  const since7 = Date.now() - 7 * 86_400_000;

  const count = async (table: string, filter?: [col: string, op: "eq" | "gt", val: string]) => {
    const q = db.from(table).select("*", { count: "exact", head: true });
    const { count: n } = await (filter ? q[filter[1]](filter[0], filter[2]) : q);
    return n ?? 0;
  };

  const [plus, aiToday, letters, drafts, features, shares, signed, emails7, inbox7, errors24, posts, queued, live, inboxRecent, errorsRecent, state, referrals, touches] = await Promise.all([
    // Commercial truth: Plus access is split from verified payment, see src/domain/commercial/entitlement.ts.
    Promise.all([db.from("profiles").select("id, plan, plus_until, plus_source, paid_until").or(`plan.eq.plus,paid_until.not.is.null`), db.from("payments").select("user_id, status, amount_kobo, currency, paid_at, refunded_at")]).then(([pr, py]) => {
      const pays = new Map<string, PaymentFact[]>();
      for (const r of py.data ?? []) pays.set(r.user_id as string, [...(pays.get(r.user_id as string) ?? []), r as PaymentFact]);
      const bySource: Record<string, number> = {};
      let access = 0;
      let payers = 0;
      for (const r of pr.data ?? []) {
        const c = commercialState({ plan: r.plan as string | null, plus_until: r.plus_until as string | null, plus_source: r.plus_source as string | null, paid_until: r.paid_until as string | null }, pays.get(r.id as string) ?? []);
        if (c.accessPlan === "plus") {
          access++;
          bySource[c.entitlementSource] = (bySource[c.entitlementSource] ?? 0) + 1;
        }
        if (isRealActivePayer(c)) payers++;
      }
      return { access, payers, bySource };
    }),
    db.from("ai_usage").select("used").eq("day", today).then(({ data }) => (data ?? []).reduce((n, r) => n + (r.used as number), 0)),
    count("ai_letters", ["month", "eq", today.slice(0, 7)]),
    db.from("ai_drafts").select("used").eq("month", today.slice(0, 7)).then(({ data }) => (data ?? []).reduce((n, r) => n + (r.used as number), 0)),
    db.from("ai_feature_uses").select("feature").gte("month", month).then(({ data }) => (data ?? []).reduce<Record<string, number>>((m, r) => ((m[r.feature as string] = (m[r.feature as string] ?? 0) + 1), m), {})),
    count("letter_shares"),
    count("letter_shares", ["status", "eq", "signed"]),
    db.from("email_log").select("key").gt("sent_at", daysAgo(7)).then(({ data }) => (data ?? []).reduce<Record<string, number>>((m, r) => {
      const k = (r.key as string).startsWith("digest") ? "digest" : "reminders";
      m[k] = (m[k] ?? 0) + 1;
      return m;
    }, {})),
    count("inbox", ["created_at", "gt", daysAgo(7)]),
    count("error_events", ["at", "gt", daysAgo(1)]),
    count("collected_posts"),
    count("collected_posts", ["status", "eq", "queued"]),
    count("collected_opportunities", ["status", "eq", "live"]),
    db.from("inbox").select("id, kind, body, reference, email, created_at").order("created_at", { ascending: false }).limit(20).then(({ data }) => data ?? []),
    db.from("error_events").select("id, at, source, message, path, deployment_id, git_sha").order("at", { ascending: false }).limit(15).then(({ data }) => data ?? []),
    db.from("collector_state").select("changed_at, deployed_at").eq("id", 1).maybeSingle().then(({ data }) => data),
    count("referrals", ["status", "eq", "confirmed"]),
    db.from("signup_attribution").select("first_source, first_medium, first_campaign, first_ref, first_referrer_host, first_landing, first_at").limit(5000).then(({ data }) => data ?? []),
  ]);
  const [added, rejected, duplicate] = await Promise.all(["added", "rejected", "duplicate"].map((st) => count("collected_posts", ["status", "eq", st])));
  const statuses = { queued, added, rejected, duplicate };

  return Response.json(
    {
      people: {
        total: users.length,
        new7: users.filter((u) => Date.parse(u.created_at) > since7).length,
        active7: users.filter((u) => u.last_sign_in_at && Date.parse(u.last_sign_in_at) > since7).length,
        plus: plus.access,
        plusAccess: plus.access,
        realActivePayers: plus.payers,
        plusBySource: plus.bySource,
        referrals,
        // Signups by first-touch channel. Accounts without a recorded touch are "unknown": never guessed or back-filled.
        acquisition: (() => {
          const by: Record<string, number> = {};
          for (const t of touches) {
            const ch = channelOfTouch({ source: t.first_source as string | null, medium: t.first_medium as string | null, campaign: t.first_campaign as string | null, ref: t.first_ref as string | null, referrerHost: t.first_referrer_host as string | null, landing: (t.first_landing as string) ?? "/", at: (t.first_at as string) ?? "" });
            by[ch] = (by[ch] ?? 0) + 1;
          }
          return { recorded: touches.length, unknown: Math.max(0, users.length - touches.length), byChannel: by };
        })(),
      },
      usage: { aiToday, lettersThisMonth: letters, draftsThisMonth: drafts, features, shares, signed, emails7 },
      inbox: { last7: inbox7, recent: inboxRecent },
      errors: {
        last24: errors24,
        recent: errorsRecent.map((e) => ({
          id: e.id,
          at: e.at,
          source: e.source,
          message: e.message,
          path: e.path,
          deploymentId: e.deployment_id ?? null,
          gitSha: e.git_sha ?? null,
        })),
      },
      collector: { posts, queued, live, statuses, changedAt: state?.changed_at ?? null, deployedAt: state?.deployed_at ?? null },
    },
    { headers: noStore },
  );
}
