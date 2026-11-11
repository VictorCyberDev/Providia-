import { z } from "zod";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { adminDb } from "@/lib/collector/db";
import { audit } from "@/lib/growth-os/jobs";

/**
 * Ambassador resource administration.
 *   GET   every resource with ALL its versions (draft, approved, retired), the live version and how many active ambassadors it reaches
 *   POST  {action:"save"}    a new text is always a NEW draft version (approved versions are immutable)
 *         {action:"decide"}  approve (names the approver and time) or retire a version; approving makes it distributable at once
 */
export const dynamic = "force-dynamic";
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/);
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), slug, kind: z.enum(["message", "image", "template", "guide"]), title: z.string().trim().min(2).max(120), body: z.string().min(1).max(4000), assetUrl: z.string().url().max(500).startsWith("https://").optional() }).strict(),
  z.object({ action: z.literal("decide"), slug, version: z.number().int().min(1), decision: z.enum(["approve", "retire"]) }).strict(),
]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  try {
    return json({ ok: true, resources: await call(await partnersRpc(), "ambassador_admin_resources", {}) });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body, 12_288);
  if (!b.ok) return b.response;
  const d = b.data;
  try {
    const rpc = await partnersRpc();
    if (d.action === "save") {
      const result = await call(rpc, "ambassador_resource_save", { p_slug: d.slug, p_kind: d.kind, p_title: d.title, p_body: d.body, p_asset_url: d.assetUrl ?? null, p_actor: a.admin.email });
      await audit(adminDb(), a.admin.email, "resource_draft_saved", "ambassador_resource", d.slug);
      return json({ ok: true, result }, 201);
    }
    const result = await call(rpc, "ambassador_resource_decide", { p_slug: d.slug, p_version: d.version, p_decision: d.decision, p_actor: a.admin.email });
    await audit(adminDb(), a.admin.email, `resource_${d.decision}`, "ambassador_resource", `${d.slug}@${d.version}`);
    return json({ ok: true, result });
  } catch (e) {
    return failure(e);
  }
}
