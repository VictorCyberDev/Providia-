import { adminOnly, noStore } from "@/lib/admin-server";
import { audit } from "@/lib/growth-os/jobs";
import { clean, isSendable, STAGES, type Stage } from "@/domain/growth/prospect";
import { liveSendEnabled } from "@/lib/partners/outreach";
import { escapeHtml, sendEmail } from "@/lib/notify";

export const dynamic = "force-dynamic";
const ID = /^[0-9a-f-]{36}$/;

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { id } = await ctx.params;
  if (!ID.test(id)) return Response.json({ reason: "bad-request" }, { status: 400, headers: noStore });
  const [p, ev] = await Promise.all([g.db.from("growth_prospects").select("*").eq("id", id).maybeSingle(), g.db.from("growth_prospect_events").select("at, actor, kind, body").eq("prospect_id", id).order("at", { ascending: false }).limit(100)]);
  if (!p.data) return Response.json({ reason: "not-found" }, { status: 404, headers: noStore });
  return Response.json({ prospect: p.data, events: ev.data ?? [], sendEnabled: liveSendEnabled() }, { headers: noStore });
}

/**
 * Operator actions. Sending is only possible from `approved_to_contact`, for an unsuppressed prospect with a PUBLIC contact email, and only
 * when PARTNER_OUTREACH_SEND=1; otherwise the message is returned for sending by hand and nothing is recorded as sent.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { id } = await ctx.params;
  const b = (await request.json().catch(() => null)) as { op?: string; stage?: string; note?: string; days?: number; subject?: string; body?: string } | null;
  if (!ID.test(id) || !b?.op) return Response.json({ reason: "bad-request" }, { status: 400, headers: noStore });
  const actor = g.userId ?? "admin";
  const { data: p } = await g.db.from("growth_prospects").select("*").eq("id", id).maybeSingle();
  if (!p) return Response.json({ reason: "not-found" }, { status: 404, headers: noStore });
  const log = (kind: string, body: string | null, detail: Record<string, unknown> = {}) => g.db.from("growth_prospect_events").insert({ prospect_id: id, actor, kind, body, detail });
  const set = (patch: Record<string, unknown>) => g.db.from("growth_prospects").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  const done = async (op: string, extra: Record<string, unknown> = {}) => {
    await audit(g.db, actor, `prospect_${op}`, "growth_prospect", id, extra);
    await g.db.from("admin_actions").update({ status: "done", resolved_at: new Date().toISOString(), resolved_by: actor, resolution: op }).eq("dedupe_key", `prospect:${id}`).eq("status", "open");
    return Response.json({ ok: true, ...extra }, { headers: noStore });
  };

  switch (b.op) {
    case "note":
      await log("note", clean(b.note, 2000));
      return done("note");
    case "stage": {
      if (!b.stage || !(STAGES as readonly string[]).includes(b.stage) || b.stage === "approved_to_contact") return Response.json({ reason: "bad-stage" }, { status: 400, headers: noStore });
      await set({ stage: b.stage, suppressed: b.stage === "suppressed" ? true : p.suppressed });
      await log("stage", `Stage → ${b.stage}`);
      return done("stage", { stage: b.stage });
    }
    case "edit_draft":
      await set({ draft_subject: clean(b.subject, 140), draft_body: clean(b.body, 1500) });
      await log("draft", "Draft edited");
      return done("edit_draft");
    case "approve": {
      if (!p.draft_body || !p.draft_subject) return Response.json({ reason: "no-draft" }, { status: 409, headers: noStore });
      if (p.suppressed) return Response.json({ reason: "suppressed" }, { status: 409, headers: noStore });
      await set({ stage: "approved_to_contact" });
      await log("stage", "Approved to contact");
      return done("approve");
    }
    case "snooze": {
      const days = Math.max(1, Math.min(180, Math.round(Number(b.days) || 7)));
      await set({ stage: "snoozed", snooze_until: new Date(Date.now() + days * 86_400_000).toISOString() });
      await log("snooze", `Snoozed ${days} days`);
      return done("snooze");
    }
    case "reject":
      await set({ stage: "lost" });
      await log("stage", clean(b.note, 500) || "Rejected");
      return done("reject");
    case "suppress":
      await set({ stage: "suppressed", suppressed: true });
      await log("suppress", clean(b.note, 500) || "Suppressed: never contact");
      return done("suppress");
    case "research_more":
      await set({ stage: "researching" });
      await log("research", "Marked for more research");
      return done("research_more");
    case "send": {
      const to = p.contact_public as string | null;
      if (!isSendable(p.stage as Stage, Boolean(p.suppressed), Boolean(to && /@/.test(to)))) return Response.json({ reason: "not-sendable" }, { status: 409, headers: noStore });
      const subject = p.draft_subject as string;
      const body = p.draft_body as string;
      if (!liveSendEnabled()) {
        await audit(g.db, actor, "prospect_export", "growth_prospect", id);
        return Response.json({ ok: true, sent: false, mode: "export", to, subject, body, note: "Live sending is off (PARTNER_OUTREACH_SEND). Nothing was sent or recorded as sent." }, { headers: noStore });
      }
      const html = body.split(/\n{2,}/).map((x) => `<p>${escapeHtml(x)}</p>`).join("");
      const ok = await sendEmail({ from: process.env.OUTREACH_FROM || "Providia <hello@providia.app>", to: to!, subject, html });
      if (!ok) {
        await log("send", "Send failed at the email provider", { ok: false });
        await audit(g.db, actor, "prospect_send_failed", "growth_prospect", id);
        return Response.json({ ok: false, reason: "provider-failed" }, { status: 502, headers: noStore });
      }
      await set({ stage: "sent" });
      await log("send", `Sent to ${to}`, { ok: true });
      return done("send", { sent: true });
    }
    case "confirm_manual_send":
      if (p.stage !== "approved_to_contact") return Response.json({ reason: "not-approved" }, { status: 409, headers: noStore });
      await set({ stage: "sent" });
      await log("send", "Sent by hand (confirmed by operator)");
      return done("confirm_manual_send");
    default:
      return Response.json({ reason: "bad-op" }, { status: 400, headers: noStore });
  }
}
