import { adminOnly, noStore } from "@/lib/admin-server";
import { gather } from "@/lib/growth-os/metrics";
import { scoreMarket } from "@/domain/growth/markets";

export const dynamic = "force-dynamic";

/** Markets: one row per declared country, plus "unknown" (not scored). The approximate signup-country signal is reported separately and never merged into declared country. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const d = await gather(g.db);
  const signal: Record<string, number> = {};
  for (const u of d.users) if (u.signal) signal[u.signal] = (signal[u.signal] ?? 0) + 1;
  const rows = d.markets.map((m) => ({ ...m, ...scoreMarket(m) })).sort((a, b) => (b.users - a.users));
  return Response.json({ markets: rows, signalCounts: signal, total: d.users.length }, { headers: noStore });
}
