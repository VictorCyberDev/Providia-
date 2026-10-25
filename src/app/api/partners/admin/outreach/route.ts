import { z } from "zod";
import { sendEmail } from "@/lib/notify";
import { SITE_URL } from "@/lib/config";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { catalogueFacts } from "@/lib/partners/catalogue-facts";
import { approveOutreach, confirmManualSend, dispatchOutreach, draftOutreach, listQueue, listTargets, liveSendEnabled, rejectOutreach, suppress } from "@/lib/partners/outreach";
import { partnersRpc } from "@/lib/partners/rpc";

/**
 * Admin (ADMIN_EMAILS) partner outreach. A person approves the exact text; the database refuses anything else.
 * GET                                       eligible VERIFIED targets, the queue, and whether live sending is switched on
 * POST { action: "draft", providerId, utility }          a utility-led draft for an eligible provider
 *      { action: "approve", id, contentHash }            approve exactly the text identified by contentHash
 *      { action: "reject", id }
 *      { action: "dispatch", id, mode }                  dry_run (default, changes nothing) | export | email (needs PARTNER_OUTREACH_SEND=1)
 *      { action: "confirm_sent", id }                    a person confirms they sent an exported message
 *      { action: "suppress", scope, value, reason }      never contact again
 */
export const dynamic = "force-dynamic";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("draft"), providerId: z.string().regex(/^provider:[a-z0-9][a-z0-9:_-]{0,80}$/), utility: z.string().max(40), widgetKey: z.string().regex(/^pk_[a-z0-9]{12}$/).optional() }).strict(),
  z.object({ action: z.literal("approve"), id: z.string().uuid(), contentHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
  z.object({ action: z.literal("reject"), id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("dispatch"), id: z.string().uuid(), mode: z.enum(["dry_run", "export", "email"]).default("dry_run") }).strict(),
  z.object({ action: z.literal("confirm_sent"), id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("suppress"), scope: z.enum(["provider", "domain", "contact"]), value: z.string().min(1).max(254), reason: z.string().min(1).max(300) }).strict(),
]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  try {
    const rpc = await partnersRpc();
    return json({ ok: true, liveSend: liveSendEnabled(), targets: await listTargets(rpc), queue: await listQueue(rpc) });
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
      case "draft": {
        const r = await draftOutreach(rpc, catalogueFacts(), SITE_URL, { providerId: d.providerId, utility: d.utility, actor: a.admin.email, widgetKey: d.widgetKey });
        return r.ok ? json({ ...r }, 201) : json({ ok: false, error: r.error }, 422);
      }
      case "approve":
        return json({ ok: true, result: await approveOutreach(rpc, d.id, a.admin.email, d.contentHash) });
      case "reject":
        await rejectOutreach(rpc, d.id, a.admin.email);
        return json({ ok: true });
      case "dispatch": {
        const r = await dispatchOutreach(rpc, { id: d.id, mode: d.mode, actor: a.admin.email, mailer: sendEmail, from: process.env.PARTNER_OUTREACH_FROM });
        return json({ ok: r.mode !== "refused" && r.mode !== "failed", result: r }, r.mode === "refused" ? 409 : r.mode === "failed" ? 502 : 200);
      }
      case "confirm_sent":
        return json({ ok: true, result: await confirmManualSend(rpc, d.id, a.admin.email) });
      case "suppress":
        await suppress(rpc, d.scope, d.value, d.reason, a.admin.email);
        return json({ ok: true });
    }
  } catch (e) {
    return failure(e);
  }
}
