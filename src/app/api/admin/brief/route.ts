import { adminOnly, noStore } from "@/lib/admin-server";
import { compileBrief } from "@/domain/growth/brief";
import { gather } from "@/lib/growth-os/metrics";

export const dynamic = "force-dynamic";

/** Morning brief compiled live from production numbers. Every actionable line carries a deep link. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const d = await gather(g.db);
  return Response.json(compileBrief(d.brief), { headers: noStore });
}
