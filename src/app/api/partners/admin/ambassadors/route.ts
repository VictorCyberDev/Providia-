import { z } from "zod";
import { AMBASSADOR_STATUSES } from "@/domain/partners/ambassador";
import { adminList, adminTransition } from "@/lib/partners/ambassadors";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { adminDb } from "@/lib/collector/db";
import { SITE_URL } from "@/lib/config";
import { emailButton, emailHtml, escapeHtml, sendEmail } from "@/lib/notify";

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

type TransitionResult = { ambassadorId?: string; userId?: string; from?: string; status?: string };

async function sendApprovalEmail(id: string, userId: string) {
  const db = adminDb();
  const [{ data: userData }, { data: ambassador }] = await Promise.all([
    db.auth.admin.getUserById(userId),
    db.from("ambassadors").select("institution").eq("id", id).maybeSingle(),
  ]);
  const email = userData?.user?.email;
  if (!email) return { sent: false, reason: "missing_email" };
  const key = `ambassador-approved:${id}`;
  const { data: existing } = await db.from("ambassador_approval_invites").select("status").eq("ambassador_id", id).maybeSingle();
  if (existing?.status === "sent" || existing?.status === "accepted") return { sent: true, reason: "already_sent" };
  await db.from("ambassador_approval_invites").upsert({ ambassador_id: id, user_id: userId, recipient: email, status: "pending", idempotency_key: key, updated_at: new Date().toISOString() }, { onConflict: "ambassador_id" });

  const workspace = `${SITE_URL}/partners/ambassador?utm_source=ambassador_approval&utm_medium=email&utm_campaign=ambassador_onboarding`;
  const sent = await sendEmail({
    from: "Providia <hello@providia.app>",
    to: email,
    subject: "You’re in — your Providia Ambassador journey starts here",
    html: emailHtml("Welcome to the Providia Ambassador Network", `<p style="margin:0 0 14px">Your application${ambassador?.institution ? ` for <strong>${escapeHtml(String(ambassador.institution))}</strong>` : ""} has been approved.</p><p style="margin:0 0 14px">You are starting at <strong>Starter</strong>. Your workspace already contains your first focused missions, progress to the next level, and the rewards that unlock as your verified impact grows.</p><p style="margin:0 0 8px"><strong>Your first moves</strong></p><ol style="margin:0 0 18px;padding-left:20px"><li>Open your ambassador workspace.</li><li>Review your first mission and approved campaign assets.</li><li>Start driving qualified student activation — not just clicks.</li></ol>${emailButton(workspace, "Open my ambassador workspace")}<p style="margin:18px 0 0;font-size:13px;color:#66736d">As you progress, you can unlock recognition, advanced resources, eligible earning campaigns and leadership tracks. Career and partner opportunities are surfaced when matching inventory exists and are not guaranteed placements.</p>`, "You received this because your Providia Ambassador application was approved."),
  });
  await db.from("ambassador_approval_invites").update({ status: sent ? "sent" : "failed", sent_at: sent ? new Date().toISOString() : null, last_error: sent ? null : "provider_send_failed", updated_at: new Date().toISOString() }).eq("ambassador_id", id);
  return { sent, reason: sent ? "sent" : "provider_send_failed" };
}

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const s = new URL(request.url).searchParams.get("status");
  if (s && !(AMBASSADOR_STATUSES as readonly string[]).includes(s)) return json({ ok: false, error: "bad_status" }, 422);
  try {
    const rpc = await partnersRpc();
    const [ambassadors, program] = await Promise.all([adminList(rpc, s ?? undefined), call(rpc, "ambassador_program_admin_snapshot", {})]);
    return json({ ok: true, ambassadors, program });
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
      case "transition": {
        const result = await adminTransition(rpc, d.id, d.to, a.admin.email, d.note) as TransitionResult;
        const approvalEmail = d.to === "approved" && result.userId ? await sendApprovalEmail(d.id, result.userId) : null;
        return json({ ok: true, result, approvalEmail });
      }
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
