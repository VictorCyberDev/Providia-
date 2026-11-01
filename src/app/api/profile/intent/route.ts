import { adminDb } from "@/lib/collector/db";
import { userFromRequest } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const INTENTS = ["today", "opportunities", "applications", "learning", "career"] as const;
type Intent = (typeof INTENTS)[number];
const valid = (v: unknown): v is Intent => typeof v === "string" && (INTENTS as readonly string[]).includes(v);

export async function GET(request: Request) {
  const who = await userFromRequest(request);
  if (!who?.user) return Response.json({ reason: "signed-out" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const { data, error } = await adminDb().from("profiles").select("onboarding_intent").eq("id", who.user.id).maybeSingle();
  if (error) return Response.json({ reason: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json({ intent: valid(data?.onboarding_intent) ? data.onboarding_intent : null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return Response.json({ reason: "cross-site" }, { status: 403 });
  const who = await userFromRequest(request);
  if (!who?.user) return Response.json({ reason: "signed-out" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { intent?: unknown } | null;
  if (!body || !valid(body.intent)) return Response.json({ reason: "bad-intent" }, { status: 400 });
  const { error } = await adminDb().from("profiles").update({ onboarding_intent: body.intent, updated_at: new Date().toISOString() }).eq("id", who.user.id);
  if (error) return Response.json({ reason: "unavailable" }, { status: 503 });
  return Response.json({ ok: true, intent: body.intent });
}
