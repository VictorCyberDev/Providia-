import { adminOnly, noStore } from "@/lib/admin-server";
import { isSectionId, loadSection, SECTION_IDS } from "@/lib/control-room/loader";
import { loaderDeps } from "@/lib/control-room/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * One Control Room section as a view model (tiles with definition, window, source, as-of and caveat, plus tables).
 * Admin only, read only. A failing section answers 200 with state "unavailable" and its reason, never a 500, so one broken
 * read model cannot hide the others; callers branch on `state`.
 */
export async function GET(request: Request, { params }: { params: Promise<{ section: string }> }) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { section } = await params;
  if (!isSectionId(section)) return Response.json({ reason: "unknown section", sections: SECTION_IDS }, { status: 404, headers: noStore });
  const view = await loadSection(section, loaderDeps(g.db));
  return Response.json(view, { headers: noStore });
}
