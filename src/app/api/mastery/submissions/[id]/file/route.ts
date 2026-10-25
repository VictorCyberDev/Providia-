import { adminDb } from "@/lib/collector/db";
import { planFromRequest } from "@/lib/plan-server";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { isUuid, json } from "@/lib/mastery/http";
import { masteryDeps } from "@/lib/mastery/runtime";

export const dynamic = "force-dynamic";

/** A 60 second signed URL for a submission's private file: the owner or an admin reviewer only. The file is never public. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!SUPABASE_ON) return json(503, { reason: "offline" });
  const who = await planFromRequest(request);
  if (!who.signedIn || !who.userId) return json(401, { reason: "signed-out" });
  const { id } = await ctx.params;
  if (!isUuid(id)) return json(404, { reason: "not-found" });
  const sub = await masteryDeps().store.getSubmission(id);
  if (!sub?.filePath || (sub.userId !== who.userId && !who.admin)) return json(404, { reason: "not-found" });
  const { data, error } = await adminDb().storage.from("mastery-artifacts").createSignedUrl(sub.filePath, 60, { download: false });
  if (error || !data) return json(502, { reason: "unavailable" });
  return json(200, { url: data.signedUrl, expiresInSeconds: 60, mime: sub.fileMime, size: sub.fileSize });
}
