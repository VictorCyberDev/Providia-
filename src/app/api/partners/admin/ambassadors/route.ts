import { z } from "zod";
import { AMBASSADOR_STATUSES } from "@/domain/partners/ambassador";
import { adminList, adminTransition } from "@/lib/partners/ambassadors";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { decisionVerdict } from "@/domain/partners/notifications";
import { processNow } from "@/lib/partners/notifications";
import { audit } from "@/lib/growth-os/jobs";
import { adminDb } from "@/lib/collector/db";

export const dynamic = "force-dynamic";

const status = z.enum(AMBASSADOR_STATUSES);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("transition"), id: z.string().uuid(), to: status, note: z.string().max(500).optional() }).strict(),
  z.object({ action: z.literal("request_info"), id: z.string().uuid(), message: z.string().trim().min(10).max(1500) }).strict(),
  z.object({ action: z.literal("resend"), notificationId: z.string().uuid() }).strict(),
  z.object({ action: z.literal("reprovision"), id: z.string().uuid() }).strict(),
  z.object({ action: z.literal("campaign"), slug, name: z.string().min(2).max(120), description: z.string().max(600).optional(), status: z.enum(["draft", "live", "paused", "ended"]).optional(), startsOn: date, endsOn: date }).strict(),
  z.object({ action: z.literal("resource"), slug, kind: z.enum(["message", "image", "template", "guide"]), title: z.string().min(2).max(120), body: z.string().min(1).max(4000), assetUrl: z.string().url().max(500).startsWith("https://").optional() }).strict(),
  z.object({ action: z.literal("resource_decide"), slug, version: z.number().int().min(1), decision: z.enum(["approve", "retire"]) }).strict(),
]);

type TransitionResult = { ambassadorId?: string; userId?: string; from?: string; status?: string };

type DetailNotification = { id: string; event: string; recipient: string; status: string; attempts: number; provider: string | null; accepted: boolean; deliveryState: string; lastError: string | null };
type Detail = { provisioning?: { ready?: boolean; provisioned?: boolean; missionsAssigned?: number; checks?: Array<{ key: string; ok: boolean; required: boolean; detail: string }> }; notifications?: DetailNotification[] };

/**
 * What the owner needs to know right after a decision. `complete` comes from decisionVerdict(): positive evidence only (a missing notification record
 * or a failing/missing provisioning check is NOT complete), and `reasons` lists every cause so the UI can say exactly what is left.
 */
async function decisionOutcome(rpc: Awaited<ReturnType<typeof partnersRpc>>, id: string, to: string) {
  await processNow(id); // fast path; the 5-minute cron worker recovers anything that is still due
  const detail = await call<Detail>(rpc, "ambassador_admin_detail", { p_id: id });
  const wanted = to === "approved" ? ["application_approved_ambassador", "application_approved_owner"] : to === "rejected" ? ["application_rejected_applicant"] : [];
  const emails = (detail.notifications ?? []).filter((n) => wanted.includes(n.event)).map((n) => ({ event: n.event, status: n.status, accepted: n.accepted, deliveryState: n.deliveryState, attempts: n.attempts, error: n.lastError }));
  const verdict = decisionVerdict({ to, notifications: (detail.notifications ?? []).map((n) => ({ event: n.event, status: n.status, accepted: n.accepted })), provisioning: detail.provisioning });
  return { emails, onboardingProvisioned: verdict.onboardingReady, provisioning: detail.provisioning ?? null, complete: verdict.complete, reasons: verdict.reasons };
}

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const s = new URL(request.url).searchParams.get("status");
  if (s && !(AMBASSADOR_STATUSES as readonly string[]).includes(s)) return json({ ok: false, error: "bad_status" }, 422);
  try {
    const rpc = await partnersRpc();
    const [ambassadors, program, notifications] = await Promise.all([adminList(rpc, s ?? undefined), call(rpc, "ambassador_program_admin_snapshot", {}), call(rpc, "ambassador_notification_summary", {})]);
    return json({ ok: true, ambassadors, program, notifications });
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
        const result = (await adminTransition(rpc, d.id, d.to, a.admin.email, d.note)) as TransitionResult;
        const outcome = await decisionOutcome(rpc, d.id, d.to);
        return json({ ok: true, result, ...outcome });
      }
      case "request_info": {
        const result = await call(rpc, "ambassador_info_request_create", { p_id: d.id, p_message: d.message, p_actor: a.admin.email });
        await processNow(d.id);
        return json({ ok: true, result }, 201);
      }
      case "reprovision": {
        // Repair path: idempotently assigns the first mission and a canonical link, then returns the independent readiness checks.
        const provisioning = await call(rpc, "ambassador_provision", { p_id: d.id });
        await audit(adminDb(), a.admin.email, "ambassador_reprovisioned", "ambassador", d.id);
        return json({ ok: true, provisioning });
      }
      case "resend": {
        const result = await call<{ id: string }>(rpc, "ambassador_notification_resend", { p_id: d.notificationId, p_actor: a.admin.email });
        const { data } = await adminDb().from("ambassador_notifications").select("ambassador_id").eq("id", d.notificationId).maybeSingle();
        await audit(adminDb(), a.admin.email, "ambassador_email_resend", "ambassador_notification", d.notificationId);
        if (data) await processNow(data.ambassador_id as string);
        return json({ ok: true, result });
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
