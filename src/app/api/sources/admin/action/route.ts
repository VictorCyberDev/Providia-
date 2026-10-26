import { adminOnly, noStore } from "@/lib/admin-server";
import { runAdminAction } from "@/lib/sources/admin-actions";
import { adminStore } from "@/lib/sources/admin-actions-server";

/**
 * POST /api/sources/admin/action: editorial actions of the sources console (clear a flag, set domain verification, review or
 * apply a correction, set source ownership). Admin only. Each is validated, idempotent and audited by the SQL function it calls.
 */
export const dynamic = "force-dynamic";

const MAX_BODY = 8_192;

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const raw = await request.text();
  if (raw.length > MAX_BODY) return Response.json({ ok: false, error: "too_large" }, { status: 413, headers: noStore });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "invalid" }, { status: 400, headers: noStore });
  }
  const r = await runAdminAction(adminStore(g.db), g.userId, body);
  return Response.json(r.body, { status: r.status, headers: noStore });
}
