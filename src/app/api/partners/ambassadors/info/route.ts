import { z } from "zod";
import { after } from "next/server";
import { adminDb } from "@/lib/collector/db";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
import { processNow } from "@/lib/partners/notifications";
import { call, partnersRpc } from "@/lib/partners/rpc";

/**
 * The applicant's side of "request more information" (0138). Always the signed-in user's OWN application; nothing names whose it is.
 * GET   the open question from the review team, if any
 * POST  { requestId, response } answer it (once); the owner is notified through the outbox
 */
export const dynamic = "force-dynamic";

const answer = z.object({ requestId: z.string().uuid(), response: z.string().trim().min(10).max(3000) }).strict();

export async function GET(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  try {
    const db = adminDb();
    const { data: a } = await db.from("ambassadors").select("id").eq("user_id", who.user.id).maybeSingle();
    if (!a) return json({ ok: true, request: null });
    const { data } = await db.from("ambassador_info_requests").select("id, message, requested_at").eq("ambassador_id", a.id).eq("status", "open").maybeSingle();
    return json({ ok: true, request: data ? { id: data.id, message: data.message, requestedAt: data.requested_at } : null });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, answer, 8_192);
  if (!b.ok) return b.response;
  try {
    await call(await partnersRpc(), "ambassador_info_respond", { p_user: who.user.id, p_request: b.data.requestId, p_response: b.data.response });
    const db = adminDb();
    const { data: a } = await db.from("ambassadors").select("id").eq("user_id", who.user.id).maybeSingle();
    if (a) after(() => processNow(a.id as string));
    return json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
