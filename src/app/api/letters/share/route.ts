import { adminDb } from "@/lib/collector/db";
import { planFromRequest } from "@/lib/plan-server";
import { SUPABASE_ON, userFromRequest } from "@/lib/supabase/server";
import { MAX_TEXT, emailReferee, forStudent, newToken, type ShareRow } from "@/lib/letter-shares";

/**
 * The student's side of a referee link.
 *   POST   { letterId, text, studentName, refereeName, refereeEmail?, details?, date?, email? } → create or refresh the link
 *   GET    ?letterId=  → status and anything the referee changed
 *   DELETE ?letterId=  → turn the link off
 */
export const dynamic = "force-dynamic";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  if (!SUPABASE_ON) return json(503, { reason: "offline" });
  const who = await planFromRequest(request);
  if (!who.userId) return json(401, { reason: "signed-out" });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const letterId = str(b?.letterId, 80);
  const text = typeof b?.text === "string" ? b.text.slice(0, MAX_TEXT) : "";
  if (!letterId || text.trim().length < 40) return json(400, { reason: "bad-request" });
  const refereeEmail = str(b?.refereeEmail, 200);
  if (refereeEmail && !EMAIL.test(refereeEmail)) return json(400, { reason: "bad-email" });

  const db = adminDb();
  const { data: existing } = await db.from("letter_shares").select("*").eq("owner", who.userId).eq("letter_id", letterId).maybeSingle();
  const prev = existing as ShareRow | null;
  if (!prev) {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { count } = await db.from("letter_shares").select("token", { count: "exact", head: true }).eq("owner", who.userId).gt("created_at", since);
    if ((count ?? 0) >= 20) return json(429, { reason: "too-many" });
  }
  const now = new Date().toISOString();
  // A changed draft needs a fresh review; an unchanged one keeps the referee's work and approval.
  const changed = !!prev && text !== (prev.referee_text ?? prev.text);
  const row = {
    token: prev?.token ?? newToken(),
    owner: who.userId,
    letter_id: letterId,
    student_name: str(b?.studentName, 120),
    referee_name: str(b?.refereeName, 120),
    referee_email: refereeEmail || prev?.referee_email || null,
    details: b?.details && typeof b.details === "object" ? b.details : null,
    letter_date: typeof b?.date === "number" ? new Date(b.date).toISOString() : (prev?.letter_date ?? now),
    text,
    ...(changed || !prev ? { referee_text: null, note: null, status: "not-opened", signed_at: null } : {}),
    revoked: false,
    updated_at: now,
    expires_at: new Date(Date.now() + 60 * 86_400_000).toISOString(),
  };
  const { data: saved, error } = await db.from("letter_shares").upsert(row, { onConflict: "token" }).select("*").single();
  if (error || !saved) return json(500, { reason: "error" });
  let share = saved as ShareRow;

  if (b?.email === true) {
    if (!share.referee_email) return json(400, { reason: "no-email", share: forStudent(share) });
    if (share.emailed_at && Date.now() - Date.parse(share.emailed_at) < 6 * 3_600_000) return json(429, { reason: "recently-emailed", share: forStudent(share) });
    const me = await userFromRequest(request);
    if (!(await emailReferee(share, me?.user.email ?? null))) return json(502, { reason: "email-failed", share: forStudent(share) });
    const { data: upd } = await db.from("letter_shares").update({ emailed_at: new Date().toISOString() }).eq("token", share.token).select("*").single();
    if (upd) share = upd as ShareRow;
  }
  return json(200, { share: forStudent(share) });
}

export async function GET(request: Request) {
  if (!SUPABASE_ON) return json(503, { reason: "offline" });
  const who = await planFromRequest(request);
  if (!who.userId) return json(401, { reason: "signed-out" });
  const letterId = new URL(request.url).searchParams.get("letterId") ?? "";
  const { data } = await adminDb().from("letter_shares").select("*").eq("owner", who.userId).eq("letter_id", letterId).maybeSingle();
  return data ? json(200, { share: forStudent(data as ShareRow) }) : json(404, { reason: "not-found" });
}

export async function DELETE(request: Request) {
  if (!SUPABASE_ON) return json(503, { reason: "offline" });
  const who = await planFromRequest(request);
  if (!who.userId) return json(401, { reason: "signed-out" });
  const letterId = new URL(request.url).searchParams.get("letterId") ?? "";
  await adminDb().from("letter_shares").update({ revoked: true, updated_at: new Date().toISOString() }).eq("owner", who.userId).eq("letter_id", letterId);
  return json(200, { ok: true });
}
