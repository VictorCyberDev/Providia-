import { adminOnly, noStore } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

/** Plus surfaces compared by deepest outcome: impressions → clicks → checkout → verified payment (last 30 days). */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { data } = await g.db.from("plus_surface_events").select("surface, event, variant").gte("at", new Date(Date.now() - 30 * 86_400_000).toISOString()).limit(100000);
  const by = new Map<string, Record<string, number>>();
  for (const e of data ?? []) {
    const k = `${e.surface}${e.variant ? `:${e.variant}` : ""}`;
    const row = by.get(k) ?? {};
    row[e.event as string] = (row[e.event as string] ?? 0) + 1;
    by.set(k, row);
  }
  const surfaces = [...by.entries()].map(([surface, c]) => ({ surface, impressions: c.upgrade_impression ?? 0, clicks: c.upgrade_clicked ?? 0, checkoutStarted: c.checkout_started ?? 0, checkoutCompleted: c.checkout_completed ?? 0, paid: c.payment_verified ?? 0 })).sort((a, b) => b.paid - a.paid || b.clicks - a.clicks);
  return Response.json({ surfaces }, { headers: noStore });
}
