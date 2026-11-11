import { z } from "zod";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { processNow } from "@/lib/partners/notifications";
import { adminDb } from "@/lib/collector/db";
import { audit } from "@/lib/growth-os/jobs";

/**
 * Mission administration.
 *   GET ?status=submitted|assigned|in_progress|verified|rejected   templates (with how many were assigned / verified) + the mission queue WITH the evidence text
 *   POST {action:"template"}  create or edit a MANUAL-evidence mission template (system missions verified from real activity can only be paused or retired)
 *        {action:"assign"}    assign a template to an approved or active ambassador (no duplicate open assignment)
 *        {action:"review"}    verify or reject a submitted mission; verifying notifies the ambassador and re-checks their level
 */
export const dynamic = "force-dynamic";
const statuses = ["assigned", "in_progress", "submitted", "verified", "rejected", "expired"] as const;
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("template"), key: z.string().regex(/^[a-z0-9][a-z0-9-]{1,59}$/), name: z.string().trim().min(3).max(120), description: z.string().trim().min(10).max(600), objective: z.string().trim().min(10).max(400),
    metric: z.string().trim().max(60).optional(), target: z.number().positive().max(100000), points: z.number().int().min(0).max(1000), status: z.enum(["active", "paused", "retired"]).optional(), evidence: z.string().trim().max(300).optional() }).strict(),
  z.object({ action: z.literal("assign"), ambassadorId: z.string().uuid(), templateId: z.string().uuid(), target: z.number().positive().max(100000).optional(), dueAt: z.string().datetime().optional() }).strict(),
  z.object({ action: z.literal("review"), missionId: z.string().uuid(), decision: z.enum(["verified", "rejected"]), note: z.string().trim().max(500).optional() }).strict(),
]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const status = new URL(request.url).searchParams.get("status");
  if (status && !(statuses as readonly string[]).includes(status)) return json({ ok: false, error: "bad_status" }, 422);
  try {
    const rpc = await partnersRpc();
    const [templates, missions] = await Promise.all([call(rpc, "ambassador_admin_mission_templates", {}), call(rpc, "ambassador_admin_missions", { p_status: status, p_limit: 150 })]);
    return json({ ok: true, templates, missions });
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
    if (d.action === "template") {
      const result = await call(rpc, "ambassador_mission_template_upsert", {
        p_key: d.key, p_name: d.name, p_description: d.description, p_objective: d.objective, p_metric: d.metric ?? "manual_evidence", p_target: d.target, p_points: d.points, p_status: d.status ?? "active",
        p_metadata: d.evidence ? { evidence: d.evidence } : {}, p_actor: a.admin.email,
      });
      await audit(adminDb(), a.admin.email, "mission_template_saved", "ambassador_mission_template", d.key);
      return json({ ok: true, result }, 201);
    }
    if (d.action === "assign") {
      const result = await call(rpc, "ambassador_mission_assign", { p_ambassador: d.ambassadorId, p_template: d.templateId, p_target: d.target ?? null, p_due: d.dueAt ?? null, p_actor: a.admin.email });
      await audit(adminDb(), a.admin.email, "mission_assigned", "ambassador", d.ambassadorId);
      return json({ ok: true, result }, 201);
    }
    const result = await call<{ ambassadorId: string }>(rpc, "ambassador_mission_review", { p_mission: d.missionId, p_decision: d.decision, p_actor: a.admin.email, p_note: d.note ?? "" });
    await audit(adminDb(), a.admin.email, `mission_${d.decision}`, "ambassador_mission", d.missionId);
    if (d.decision === "verified") await processNow(result.ambassadorId);
    return json({ ok: true, result });
  } catch (e) {
    return failure(e);
  }
}
