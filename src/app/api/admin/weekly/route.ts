import { adminOnly, noStore } from "@/lib/admin-server";
import { compileWeekly } from "@/domain/growth/weekly";
import { gather } from "@/lib/growth-os/metrics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const now = Date.now();
  const since = (d: number) => new Date(now - d * 86_400_000).toISOString();
  const [d, pays, surf, failed, last, prospects] = await Promise.all([
    gather(g.db),
    g.db.from("payments").select("status, amount_minor, amount_kobo, currency, paid_at, refunded_at").limit(50000),
    g.db.from("plus_surface_events").select("surface, event, currency, at").gte("at", since(7)).limit(100000),
    g.db.from("job_runs").select("*", { count: "exact", head: true }).eq("status", "failed").gte("started_at", since(7)),
    g.db.from("job_runs").select("started_at").eq("job", "growth_intelligence").eq("status", "succeeded").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    g.db.from("growth_prospects").select("stage").limit(20000),
  ]);
  const inWeek = (iso: string | null, a: number, b: number) => Boolean(iso) && Date.parse(iso as string) >= now - a * 86_400_000 && Date.parse(iso as string) < now - b * 86_400_000;
  const verified = (pays.data ?? []).filter((p) => p.status === "success" && !p.refunded_at);
  const rev: Record<string, number> = {};
  for (const p of verified) if (inWeek(p.paid_at as string, 7, 0)) rev[p.currency as string] = (rev[p.currency as string] ?? 0) + Number(p.amount_minor ?? p.amount_kobo ?? 0);
  const users = d.users;
  const week = (u: { created: number }) => u.created >= now - 7 * 86_400_000;
  const prev = (u: { created: number }) => u.created >= now - 14 * 86_400_000 && u.created < now - 7 * 86_400_000;
  const cur = new Map<string, { currency: string; priceViews: number; clicks: number; checkouts: number; paid: number }>();
  const sf = new Map<string, { surface: string; impressions: number; clicks: number; paid: number }>();
  for (const e of surf.data ?? []) {
    const c = cur.get((e.currency as string) ?? "unknown") ?? { currency: (e.currency as string) ?? "unknown", priceViews: 0, clicks: 0, checkouts: 0, paid: 0 };
    const s = sf.get(e.surface as string) ?? { surface: e.surface as string, impressions: 0, clicks: 0, paid: 0 };
    if (e.event === "price_view") c.priceViews++;
    if (e.event === "upgrade_clicked") { c.clicks++; s.clicks++; }
    if (e.event === "upgrade_impression") s.impressions++;
    if (e.event === "checkout_started") c.checkouts++;
    if (e.event === "payment_verified") { c.paid++; s.paid++; }
    cur.set(c.currency, c);
    sf.set(s.surface, s);
  }
  const stage = (s: string) => (prospects.data ?? []).filter((p) => p.stage === s).length;
  return Response.json(
    compileWeekly({
      asOf: new Date().toISOString(),
      signups: { week: users.filter(week).length, prev: users.filter(prev).length },
      activated: { week: users.filter((u) => week(u) && u.activated).length, prev: users.filter((u) => prev(u) && u.activated).length },
      returning: { week: users.filter((u) => u.lastSeen && u.lastSeen >= now - 7 * 86_400_000 && u.created < now - 86_400_000).length, prev: users.filter((u) => u.lastSeen && u.lastSeen >= now - 14 * 86_400_000 && u.lastSeen < now - 7 * 86_400_000 && u.created < now - 8 * 86_400_000).length },
      payments: { week: verified.filter((p) => inWeek(p.paid_at as string, 7, 0)).length, prev: verified.filter((p) => inWeek(p.paid_at as string, 14, 7)).length, revenueMinorWeek: rev },
      refunds: { week: (pays.data ?? []).filter((p) => inWeek(p.refunded_at as string, 7, 0)).length },
      currencies: [...cur.values()],
      surfaces: [...sf.values()],
      markets: d.brief.markets,
      jobs: { failed7d: failed.count ?? 0, lastGrowthRunAt: (last.data?.started_at as string) ?? null },
      prospects: { readyForReview: stage("ready_for_review"), sent: stage("sent"), replied: stage("replied") },
    }),
    { headers: noStore },
  );
}
