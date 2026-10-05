import { adminDb } from "@/lib/collector/db";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { MAX_TEXT, byToken, emailStudent, isLive } from "@/lib/letter-shares";

/**
 * The referee's side of a referee link (no account; the unguessable token is the key).
 *   GET  → the letter to review (marks it opened)
 *   POST { action: "save" | "changes" | "sign", text, note?, confirm? }
 */
export const dynamic = "force-dynamic";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!SUPABASE_ON) return json(503, { reason: "offline" });
  const { token } = await params;
  const r = await byToken(token);
  if (!r) return json(404, { reason: "not-found" });
  if (!isLive(r)) return json(410, { reason: r.revoked ? "revoked" : "expired" });
  if (r.status === "not-opened") {
    await adminDb().from("letter_shares").update({ status: "opened", opened_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("token", r.token);
  }
  return json(200, {
    studentName: r.student_name,
    refereeName: r.referee_name,
    details: r.details,
    date: Date.parse(r.letter_date),
    text: r.referee_text ?? r.text,
    status: r.status === "not-opened" ? "opened" : r.status,
    note: r.note,
    signedAt: r.signed_at ? Date.parse(r.signed_at) : null,
  });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!SUPABASE_ON) return json(503, { reason: "offline" });
  const { token } = await params;
  const r = await byToken(token);
  if (!r) return json(404, { reason: "not-found" });
  if (!isLive(r)) return json(410, { reason: r.revoked ? "revoked" : "expired" });
  const b = (await request.json().catch(() => null)) as { action?: string; text?: unknown; note?: unknown; confirm?: unknown } | null;
  const action = b?.action;
  const text = typeof b?.text === "string" ? b.text.slice(0, MAX_TEXT) : null;
  const note = typeof b?.note === "string" ? b.note.trim().slice(0, 2000) : "";
  if (!text || text.trim().length < 40 || !["save", "changes", "sign"].includes(action ?? "")) return json(400, { reason: "bad-request" });
  if (r.status === "signed" && action !== "sign") return json(409, { reason: "already-signed" });
  if (action === "changes" && !note) return json(400, { reason: "note-needed" });
  if (action === "sign" && b?.confirm !== true) return json(400, { reason: "confirm-needed" });

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { referee_text: text, updated_at: now };
  if (action === "changes") Object.assign(patch, { status: "changes", note });
  if (action === "sign") Object.assign(patch, { status: "signed", signed_at: now, note: note || null });
  if (action === "save" && r.status === "not-opened") patch.status = "opened";
  const { data, error } = await adminDb().from("letter_shares").update(patch).eq("token", r.token).select("*").single();
  if (error || !data) return json(500, { reason: "error" });
  if (action !== "save") await emailStudent(data as typeof r, action as "signed" | "changes").catch(() => false);
  return json(200, { status: (data as typeof r).status, signedAt: (data as typeof r).signed_at });
}
