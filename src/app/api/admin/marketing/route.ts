import { adminOnly, noStore } from "@/lib/admin-server";
import { loadMarketing } from "@/lib/marketing/load";

/**
 * Admin › Marketing. GET ?days=7|30|90 → traffic and conversion by country, channel, campaign, device and page, the funnel, a daily trend,
 * and registered users by country. Aggregates only (groups under 5 are removed), read with the service role behind the admin check.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const q = Number(new URL(request.url).searchParams.get("days"));
  const days = [7, 30, 90].includes(q) ? q : 30;
  try {
    return Response.json(await loadMarketing(g.db, days), { headers: noStore });
  } catch (e) {
    console.error("marketing admin failed", e instanceof Error ? e.message.slice(0, 200) : "unknown");
    return Response.json({ reason: "unavailable" }, { status: 502, headers: noStore });
  }
}
