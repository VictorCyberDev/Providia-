import type { SupabaseClient } from "@supabase/supabase-js";
import { adminOnly, daysAgo, noStore } from "@/lib/admin-server";
import { FEATURE_NAMES, type Advice, type Funnel, type Insights, type Report, type SeoFunnelRow } from "@/lib/insights";

/**
 * Admin › Insights.
 *   GET  ?days=7|30|90 → traffic, time on site, sources, countries, devices, features used, sign-up funnel, tips
 *   POST { days }      → a marketing and product plan written by AI from those numbers
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);
const mins = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s` : `${Math.round(ms / 1000)} s`);

async function build(sb: SupabaseClient, days: number): Promise<Insights> {
  const { data } = await sb.rpc("analytics_report", { p_days: days });
  const report = data as Report;
  const requestedSince = Date.parse(daysAgo(days));
  const sessionStart = report.sessionStart ? Date.parse(report.sessionStart) : Number.NaN;
  // During rollout, session tracking starts part-way through a 30/90-day report. Use
  // that same start time for auth sign-ups so conversion never mixes mismatched windows.
  const since = Number.isFinite(sessionStart) ? Math.max(requestedSince, sessionStart) : requestedSince;
  const sessions = Number(report.sessions ?? 0);

  const users: Array<{ id: string; created_at: string }> = [];
  for (let page = 1; page < 20; page++) {
    const { data: u } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    users.push(...(u?.users ?? []));
    if ((u?.users.length ?? 0) < 1000) break;
  }
  const fresh = new Set(users.filter((u) => Date.parse(u.created_at) > since).map((u) => u.id));
  const [{ data: states }, { count: plus }, { data: rawSeoRows }] = await Promise.all([
    sb.from("user_state").select("user_id, state"),
    sb.from("profiles").select("id", { count: "exact", head: true }).or(`plan.eq.plus,paid_until.gt.${new Date().toISOString()}`),
    sb.from("seo_acquisition_funnel").select("*").gte("report_date", daysAgo(days).slice(0, 10)).order("report_date", { ascending: false }).limit(3000),
  ]);
  const seoGroups = new Map<string, SeoFunnelRow>();
  for (const row of (rawSeoRows ?? []) as SeoFunnelRow[]) {
    const key = row.source + "\\u0000" + row.landing_page;
    const existing = seoGroups.get(key) ?? {
      source: row.source, landing_page: row.landing_page, landing_sessions: 0, organic_landing_sessions: 0,
      opportunity_view_sessions: 0, save_intent_sessions: 0, eligibility_intent_sessions: 0,
      eligibility_check_sessions: 0, attributed_signups: 0, attributed_users_with_save_action: 0,
      attributed_users_with_eligibility_intent: 0, attributed_users_with_eligibility_check: 0, attributed_paid_users: 0,
    };
    for (const field of [
      "landing_sessions", "organic_landing_sessions", "opportunity_view_sessions", "save_intent_sessions",
      "eligibility_intent_sessions", "eligibility_check_sessions", "attributed_signups",
      "attributed_users_with_save_action", "attributed_users_with_eligibility_intent",
      "attributed_users_with_eligibility_check", "attributed_paid_users",
    ] as const) existing[field] += Number(row[field] ?? 0);
    seoGroups.set(key, existing);
  }
  const seoFunnel = [...seoGroups.values()]
    .sort((a, b) => b.organic_landing_sessions - a.organic_landing_sessions || b.attributed_signups - a.attributed_signups || b.landing_sessions - a.landing_sessions)
    .slice(0, 50);
  const mine = (states ?? []).filter((s) => fresh.has(s.user_id as string)).map((s) => s.state as { profile?: { onboarded?: boolean }; saved?: string[]; applications?: unknown[] });
  const funnel: Funnel = {
    sessions,
    measurementStart: sessions > 0 ? new Date(since).toISOString() : null,
    signups: fresh.size,
    onboarded: mine.filter((s) => s.profile?.onboarded).length,
    saved: mine.filter((s) => (s.saved?.length ?? 0) > 0).length,
    applied: mine.filter((s) => (s.applications?.length ?? 0) > 0).length,
    plus: plus ?? 0,
  };
  return { days, report, funnel, seoFunnel, tips: tips(report, funnel) };
}

/** Plain rules over the numbers, so there's always something to act on without AI. */
function tips(r: Report, f: Funnel): Insights["tips"] {
  const out: Insights["tips"] = [];
  if (r.visitors < 30) out.push({ title: "Get the first visitors in", body: "Too few visits to read trends yet. Share scholarship pages in WhatsApp status, student Telegram groups, X and LinkedIn with ?utm_source= links (for example providia.app/scholarships?utm_source=whatsapp) so this page can tell you which channel works." });
  const mobile = r.devices.find((d) => d.label === "mobile");
  const total = r.devices.reduce((n, d) => n + d.n, 0);
  if (mobile && pct(mobile.n, total) >= 60) out.push({ title: `${pct(mobile.n, total)}% of visits are on phones`, body: "Design ads as vertical (9:16) videos and short image posts, and push “Install the app”. Instagram/TikTok/WhatsApp Status beat desktop banners for this audience." });
  const top = r.referrers.find((x) => x.label !== "Direct / app");
  if (top) out.push({ title: `${top.label} sends the most visitors`, body: `Double down there: post every new scholarship on ${top.label} and test one paid boost on your best-performing post before trying a new channel.` });
  const c = r.countries[0];
  if (c && r.countries.length > 1) out.push({ title: `Most visitors are in ${c.label}`, body: `Target ads at ${c.label} first. The next countries (${r.countries.slice(1, 4).map((x) => x.label).join(", ")}) are candidates for local scholarship roundups.` });
  if (f.sessions >= 30 && pct(f.signups, f.sessions) < 5) out.push({ title: `Only ${pct(f.signups, f.sessions)}% of measured sessions sign up`, body: "Add a stronger call to action on scholarship pages (e.g. “Get a reminder before this closes”) and make Google sign-up the first button." });
  if (f.signups >= 5 && pct(f.saved, f.signups) < 50) out.push({ title: "New accounts aren’t saving scholarships", body: "Show 3 matches straight after onboarding with a big Save button; saving is what triggers the reminder emails that bring people back." });
  if (r.bounceRate >= 70 && r.visitors >= 30) out.push({ title: `${r.bounceRate}% of daily visits see one page only`, body: "Link related scholarships and guides at the end of every article, and keep the page fast on 3G." });
  const ev = r.events.slice(0, 3).map((e) => FEATURE_NAMES[e.label] ?? e.label);
  if (ev.length) out.push({ title: `Most-used: ${ev.join(", ")}`, body: "Lead your ads and app-store style screenshots with these. Features people already use are your best selling point." });
  if (r.avgVisitMs > 0) out.push({ title: `Average daily visit: ${mins(r.avgVisitMs)}`, body: r.avgVisitMs < 45_000 ? "Short visits: put the deadline, amount and who can apply at the very top of each listing." : "People read properly. Longer guides and how-to articles will rank well and convert." });
  const peak = [...r.hours].sort((a, b) => b.n - a.n)[0];
  if (peak) out.push({ title: `Busiest hour: ${String(peak.h).padStart(2, "0")}:00 (Lagos time)`, body: "Schedule social posts and boosted ads to start an hour before this." });
  return out.slice(0, 8);
}

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const days = [7, 30, 90].includes(Number(new URL(request.url).searchParams.get("days"))) ? Number(new URL(request.url).searchParams.get("days")) : 30;
  return Response.json(await build(g.db, days), { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const key = process.env.GROQ_API_KEY;
  if (!key) return Response.json({ reason: "off" }, { status: 503 });
  const b = (await request.json().catch(() => ({}))) as { days?: number };
  const ins = await build(g.db, [7, 30, 90].includes(Number(b.days)) ? Number(b.days) : 30);
  const r = ins.report;
  const summary = {
    period_days: ins.days,
    visitor_days: r.visitors,
    measured_sessions: r.sessions ?? 0,
    session_tracking_start: r.sessionStart ?? null,
    session_coverage_pct: r.sessionCoveragePct ?? 0,
    page_views: r.views,
    avg_daily_visit: mins(r.avgVisitMs),
    daily_visit_bounce_rate_pct: r.bounceRate,
    installed_app_pct: r.installedShare,
    funnel: ins.funnel,
    seo_acquisition_funnel: ins.seoFunnel,
    top_pages: r.pages.slice(0, 10).map((p) => ({ path: p.path, views: p.views, avg_s: p.avg_ms ? Math.round(p.avg_ms / 1000) : null })),
    sources: r.referrers,
    campaigns: r.campaigns,
    countries: r.countries,
    devices: r.devices,
    busiest_hours_lagos: [...r.hours].sort((a, b) => b.n - a.n).slice(0, 3),
    features: r.events.map((e) => ({ feature: FEATURE_NAMES[e.label] ?? e.label, uses: e.n, daily_visitors: e.visitors, sessions: e.sessions })),
  };
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "openai/gpt-oss-120b",
      temperature: 0.4,
      reasoning_effort: "medium",
      include_reasoning: false,
      max_completion_tokens: 1800,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are a growth adviser for Providia, a global scholarship, opportunity and career app for students and early-career people worldwide (a free plan plus a paid Plus plan priced per market; ads on public pages). From the analytics below, give 6 to 8 specific, practical recommendations covering marketing channels, paid ads (where, who, budget split, creative), content/SEO, product changes that would lift sign-ups or Plus upgrades, and what to measure next. Base every point on the numbers; if data is thin, say what to test first. Plain British English, no markdown. Reply as JSON: {\"advice\": [{\"title\": \"...\", \"why\": \"the numbers behind it\", \"action\": \"exactly what to do this week\"}]}",
        },
        { role: "user", content: JSON.stringify(summary) },
      ],
    }),
    signal: AbortSignal.timeout(50_000),
  }).catch(() => null);
  if (!res?.ok) return Response.json({ reason: "busy" }, { status: 502 });
  const data = (await res.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }> | null } | null;
  try {
    const out = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as { advice?: Advice[] };
    const advice = (out.advice ?? []).slice(0, 8).map((a) => ({ title: String(a.title ?? "").slice(0, 160), why: String(a.why ?? "").slice(0, 400), action: String(a.action ?? "").slice(0, 500) }));
    return Response.json({ advice }, { headers: noStore });
  } catch {
    return Response.json({ reason: "busy" }, { status: 502 });
  }
}
