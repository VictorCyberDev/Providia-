import { NG_LETTERHEADS } from "@/data/letterheads-ng";
import type { Letterhead } from "@/data/letterheads";
import { adminDb } from "@/lib/collector/db";
import { planFromRequest } from "@/lib/plan-server";
import { SUPABASE_ON } from "@/lib/supabase/server";

/**
 * The official letterhead library, for Plus members and admins only.
 * GET: the library (team-added ones first). POST/DELETE: admins add, correct or remove a letterhead.
 * Without Supabase (local development and tests) the built-in library is returned to anyone.
 */
export const dynamic = "force-dynamic";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function custom(): Promise<Letterhead[]> {
  if (!process.env.SUPABASE_SECRET_KEY) return [];
  const { data } = await adminDb().from("letterheads_custom").select("record").order("updated_at", { ascending: false });
  return (data ?? []).map((r) => r.record as Letterhead);
}

export async function GET(request: Request) {
  if (!SUPABASE_ON) return json(200, { letterheads: NG_LETTERHEADS });
  const who = await planFromRequest(request);
  if (!who.signedIn) return json(401, { reason: "signed-out" });
  if (!who.plus && !who.admin) return json(403, { reason: "plus-only" });
  const extra = await custom();
  const ids = new Set(extra.map((l) => l.id));
  return json(200, { letterheads: [...extra, ...NG_LETTERHEADS.filter((l) => !ids.has(l.id))] });
}

export async function POST(request: Request) {
  const who = await planFromRequest(request);
  if (!who.admin) return json(403, { reason: "admin-only" });
  const lh = (await request.json().catch(() => null)) as Letterhead | null;
  if (!lh?.id || !lh.institution || !Array.isArray(lh.addressLines)) return json(400, { reason: "bad-request" });
  const { error } = await adminDb().from("letterheads_custom").upsert({ id: lh.id, record: { ...lh, sample: false }, updated_at: new Date().toISOString() });
  if (error) return json(500, { reason: "save-failed" });
  await adminDb().from("letterhead_requests").delete().eq("name_key", lh.institution.trim().toLowerCase());
  return json(200, { ok: true });
}

export async function DELETE(request: Request) {
  const who = await planFromRequest(request);
  if (!who.admin) return json(403, { reason: "admin-only" });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return json(400, { reason: "bad-request" });
  await adminDb().from("letterheads_custom").delete().eq("id", id);
  return json(200, { ok: true });
}
