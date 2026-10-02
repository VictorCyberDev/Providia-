import { adminDb } from "@/lib/collector/db";
import { planFromRequest } from "@/lib/plan-server";

/** Universities students asked for that aren't in the library yet (admins only). */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await planFromRequest(request);
  if (!who.admin) return Response.json({ reason: "admin-only" }, { status: 403 });
  const { data } = await adminDb().from("letterhead_requests").select("name_key, name, count, last_at").order("count", { ascending: false }).limit(200);
  return Response.json({ requests: (data ?? []).map((r) => ({ id: r.name_key, name: r.name, count: r.count, at: Date.parse(r.last_at) })) }, { headers: { "Cache-Control": "private, no-store" } });
}
