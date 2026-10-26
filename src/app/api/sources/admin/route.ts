import { adminOnly, noStore } from "@/lib/admin-server";
import { loadAdminConsole } from "@/lib/sources/admin-console";

/** GET /api/sources/admin: read model for /admin/sources. Admin only (ADMIN_EMAILS). Fails closed: a partial read is a 503, never partial numbers. */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  try {
    return Response.json(await loadAdminConsole(g.db), { headers: noStore });
  } catch (e) {
    console.error("sources console read failed", e instanceof Error ? e.message : "unknown");
    return Response.json({ reason: "sources_unavailable" }, { status: 503, headers: noStore });
  }
}
