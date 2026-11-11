import { z } from "zod";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { processAmbassadorNotifications } from "@/lib/partners/notifications";
import { adminDb } from "@/lib/collector/db";
import { audit } from "@/lib/growth-os/jobs";

/**
 * Notification monitoring and recovery.
 *   GET ?filter=all|attention|pending|retry_scheduled|permanently_failed|sent|suppressed   summary + the rows (provider acceptance and delivery shown separately)
 *   POST {action:"process"}  run the worker now (also runs the rank-advancement sweep); returns what it did
 *        {action:"resend"}   queue a permanently failed or bounced email again
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const filters = ["all", "attention", "pending", "retry_scheduled", "permanently_failed", "sent", "suppressed"] as const;
const body = z.discriminatedUnion("action", [z.object({ action: z.literal("process") }).strict(), z.object({ action: z.literal("resend"), notificationId: z.string().uuid() }).strict()]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const filter = new URL(request.url).searchParams.get("filter") ?? "attention";
  if (!(filters as readonly string[]).includes(filter)) return json({ ok: false, error: "bad_status" }, 422);
  try {
    const rpc = await partnersRpc();
    const [summary, notifications] = await Promise.all([call(rpc, "ambassador_notification_summary", {}), call(rpc, "ambassador_notification_list", { p_filter: filter, p_limit: 150 })]);
    return json({ ok: true, summary, notifications });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body, 1_024);
  if (!b.ok) return b.response;
  try {
    if (b.data.action === "process") {
      const report = await processAmbassadorNotifications({ limit: 50, sweep: true });
      await audit(adminDb(), a.admin.email, "ambassador_notifications_processed", "ambassador_notification", null);
      return json({ ok: true, report: { claimed: report.claimed, sent: report.sent, retryScheduled: report.retryScheduled, permanentlyFailed: report.permanentlyFailed, deferred: report.deferred, suppressed: report.suppressed, rankAdvances: report.rankAdvances } });
    }
    const result = await call(await partnersRpc(), "ambassador_notification_resend", { p_id: b.data.notificationId, p_actor: a.admin.email });
    await audit(adminDb(), a.admin.email, "ambassador_email_resend", "ambassador_notification", b.data.notificationId);
    return json({ ok: true, result });
  } catch (e) {
    return failure(e);
  }
}
