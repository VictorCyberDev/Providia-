import { adminOnly, noStore } from "@/lib/admin-server";
import { loadAllSections } from "@/lib/control-room/loader";
import { loaderDeps } from "@/lib/control-room/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Every Control Room section, loaded concurrently with per-section isolation. Admin only, read only. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const sections = await loadAllSections(loaderDeps(g.db));
  return Response.json({ generatedAt: new Date().toISOString(), sections }, { headers: noStore });
}
