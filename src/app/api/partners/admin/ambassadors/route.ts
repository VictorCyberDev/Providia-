import { z } from "zod";
import { AMBASSADOR_STATUSES } from "@/domain/partners/ambassador";
import { adminList, adminTransition } from "@/lib/partners/ambassadors";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";

/**
 * Admin (ADMIN_EMAILS) ambassador workflow.
 * GET  ?status=applied              applications (the only place an applicant's motivation text is shown)
 * POST { action: "transition", id, to, note? }
 *      { action: "campaign", slug, name, description?, status?, startsOn?, endsOn? }
 *      { action: "resource", slug, kind, title, body, assetUrl? }       saves a NEW draft version
 *      { action: "resource_decide", slug, version, decision }           approve | retire
 * The graph (applied -> approved -> active -> paused) is enforced by the database; the admin email is logged as the actor.
 */
export const dynamic = "force-dynamic";

const status = z.enum(AMBASSADOR_STATUSES);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("transition"), id: z.string().uuid(), to: status, note: z.string().max(500).optional() }).strict(),
  z.object({ action: z.literal("campaign"), slug, name: z.string().min(2).max(120), description: z.string().max(600).optional(), status: z.enum(["draft", "live", "ended"]).optional(), startsOn: date, endsOn: date }).strict(),
  z.object({ action: z.literal("resource"), slug, kind: z.enum(["message", "image", "template", "guide"]), title: z.string().min(2).max(120), body: z.string().min(1).max(4000), assetUrl: z.string().url().max(500).startsWith("https://").optional() }).strict(),
  z.object({ action: z.literal("resource_decide"), slug, version: z.number().int().min(1), decision: z.enum(["approve", "retire"]) }).strict(),
]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const s = new URL(request.url).searchParams.get("status");
  if (s && !(AMBASSADOR_STATUSES as readonly string[]).includes(s)) return json({ ok: false, error: "bad_status" }, 422);
  try {
    return json({ ok: true, ambassadors: await adminList(await partnersRpc(), s ?? undefined) });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body, 8_192);
  if (!b.ok) return b.response;
  const d = b.data;
  try {
    const rpc = await partnersRpc();
    switch (d.action) {
      case "transition":
        return json({ ok: true, result: await adminTransition(rpc, d.id, d.to, a.admin.email, d.note) });
      case "campaign":
        return json({ ok: true, result: await call(rpc, "ambassador_campaign_upsert", { p_slug: d.slug, p_name: d.name, p_description: d.description ?? "", p_status: d.status ?? "draft", p_starts: d.startsOn ?? null, p_ends: d.endsOn ?? null, p_actor: a.admin.email }) });
      case "resource":
        return json({ ok: true, result: await call(rpc, "ambassador_resource_save", { p_slug: d.slug, p_kind: d.kind, p_title: d.title, p_body: d.body, p_asset_url: d.assetUrl ?? null, p_actor: a.admin.email }) }, 201);
      case "resource_decide":
        return json({ ok: true, result: await call(rpc, "ambassador_resource_decide", { p_slug: d.slug, p_version: d.version, p_decision: d.decision, p_actor: a.admin.email }) });
    }
  } catch (e) {
    return failure(e);
  }
}
