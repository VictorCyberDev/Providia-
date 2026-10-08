import { adminDb } from "@/lib/collector/db";
import { SUPABASE_ON, userFromRequest } from "@/lib/supabase/server";
import { clientIp, networkHash, networkOf } from "@/lib/trial";

/**
 * Start the one-time 7-day Plus trial. The server decides (supabase/migrations/0017): once per account, and one trial
 * per network a year, recorded only as a keyed one-way code of the network (never the address itself).
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!SUPABASE_ON || !process.env.SUPABASE_SECRET_KEY) return Response.json({ ok: false, reason: "offline" }, { status: 503 });
  const who = await userFromRequest(request);
  if (!who) return Response.json({ ok: false, reason: "signed-out" }, { status: 401 });
  const ip = clientIp(request.headers);
  const network = ip ? networkOf(ip) : null;
  const hash = network ? networkHash(network, process.env.SUPABASE_SECRET_KEY) : null;
  const { data, error } = await adminDb().rpc("start_plus_trial_for", { p_user: who.user.id, p_ip_hash: hash });
  if (error || !data) return Response.json({ ok: false, reason: "error" }, { status: 502 });
  const r = data as { ok: boolean; reason?: string; until?: string };
  return Response.json(r, { status: r.ok ? 200 : 409, headers: { "Cache-Control": "no-store" } });
}
