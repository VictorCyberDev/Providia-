import { z } from "zod";
import { adminDb } from "@/lib/collector/db";
import { json, readBody, requireUser } from "@/lib/partners/http";
import { validTouch } from "@/domain/attribution/touch";

/**
 * POST /api/attribution/claim
 * A signed-in browser submits the first and last touch it recorded (campaign tags, referral code, external referrer HOST, landing PATH).
 * Stored once per account in signup_attribution (service role only). Rules: the account must be under 7 days old (older accounts are never
 * back-filled, unknown stays unknown); the first touch is written once and never overwritten; the last touch may move forward in time.
 * The response never echoes stored values.
 */
export const dynamic = "force-dynamic";

const body = z.object({ first: z.unknown(), last: z.unknown(), signupSessionId: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/).optional() });
const MAX_ACCOUNT_AGE_MS = 7 * 86_400_000;

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const parsed = await readBody(request, body, 4096);
  if (!parsed.ok) return parsed.response;
  const first = validTouch(parsed.data.first);
  const last = validTouch(parsed.data.last) ?? first;
  if (!first || !last) return json({ ok: true, stored: false });
  try {
    const db = adminDb();
    const { data: au } = await db.auth.admin.getUserById(who.user.id);
    const created = au?.user?.created_at ? Date.parse(au.user.created_at) : NaN;
    if (!Number.isFinite(created) || Date.now() - created > MAX_ACCOUNT_AGE_MS) return json({ ok: true, stored: false });
    const { data: row } = await db.from("signup_attribution").select("user_id, last_at, first_session_id, signup_session_id").eq("user_id", who.user.id).maybeSingle();
    const edge = (request.headers.get("x-vercel-ip-country") ?? "").toUpperCase();
    const signal = /^[A-Z]{2}$/.test(edge) ? edge : null; // an approximate signal from the request edge, never the declared country
    const lastCols = { last_source: last.source, last_medium: last.medium, last_campaign: last.campaign, last_ref: last.ref, last_referrer_host: last.referrerHost, last_landing: last.landing, last_at: last.at, last_session_id: last.sessionId ?? null, updated_at: new Date().toISOString() };
    if (!row) {
      const { error } = await db.from("signup_attribution").insert({
        user_id: who.user.id,
        first_source: first.source, first_medium: first.medium, first_campaign: first.campaign, first_ref: first.ref, first_referrer_host: first.referrerHost, first_landing: first.landing, first_at: first.at, first_session_id: first.sessionId ?? null,
        signup_session_id: parsed.data.signupSessionId ?? null,
        signup_country_signal: signal,
        ...lastCols,
      });
      if (error && error.code !== "23505") throw error;
    } else if (!row.last_at || Date.parse(last.at) > Date.parse(row.last_at as string) || (!row.first_session_id && Boolean(first.sessionId)) || (!row.signup_session_id && Boolean(parsed.data.signupSessionId))) {
      const { error } = await db.from("signup_attribution").update({ ...lastCols, first_session_id: row.first_session_id ?? first.sessionId ?? null, signup_session_id: row.signup_session_id ?? parsed.data.signupSessionId ?? null }).eq("user_id", who.user.id);
      if (error) throw error;
    }
    return json({ ok: true, stored: true });
  } catch {
    return json({ ok: false, error: "unavailable" }, 500);
  }
}
