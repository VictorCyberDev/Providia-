import { z } from "zod";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { adminDb } from "@/lib/collector/db";
import { audit } from "@/lib/growth-os/jobs";

/**
 * Campaign administration for the standalone Ambassador site.
 *   GET   every campaign with its REAL performance: links, ambassadors, visits (anonymous counter), sign-ups, activated, held
 *   POST  create / edit / publish (live) / pause / end:  {slug, name, description?, status, startsOn?, endsOn?}
 * Pausing stops new links for the campaign; existing links keep working. Admin only (ADMIN_EMAILS + confirmed email); every change is audited.
 */
export const dynamic = "force-dynamic";
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const upsert = z.object({ slug, name: z.string().trim().min(2).max(120), description: z.string().max(600).optional(), status: z.enum(["draft", "live", "paused", "ended"]), startsOn: date, endsOn: date }).strict();

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  try {
    return json({ ok: true, campaigns: await call(await partnersRpc(), "ambassador_admin_campaigns", {}) });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, upsert, 4_096);
  if (!b.ok) return b.response;
  const d = b.data;
  try {
    const result = await call(await partnersRpc(), "ambassador_campaign_upsert", { p_slug: d.slug, p_name: d.name, p_description: d.description ?? "", p_status: d.status, p_starts: d.startsOn ?? null, p_ends: d.endsOn ?? null, p_actor: a.admin.email });
    await audit(adminDb(), a.admin.email, `campaign_${d.status}`, "ambassador_campaign", d.slug);
    return json({ ok: true, result });
  } catch (e) {
    return failure(e);
  }
}
