import { z } from "zod";
import { DEMO_TODAY, getOpportunities } from "@/data";
import { SITE_URL } from "@/lib/config";
import { candidateProviders } from "@/lib/leads/facts";
import { assessAll, assessProvider, draftFromDossier, listQueue, outreachLog, pipeline, recordOfficialContact, recordOutcome, SOURCE_RPC } from "@/lib/leads/service";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { guardRpc, leadsRpc, serviceRpc } from "@/lib/partners/rpc";

/**
 * Admin (ADMIN_EMAILS) lead qualification and outreach drafting.
 * GET                                     the qualified/unqualified leads with their dossiers, the outreach log and the pipeline counts
 * POST { action: "assess", providerId }   assess one provider now (evidence, criteria, offer, conversion plan) and record the dossier
 *      { action: "assess_all" }           assess every provider that has a partnership contact
 *      { action: "draft", dossierId }     draft from a QUALIFIED dossier only. Approval, dispatch and suppression stay on /api/partners/admin/outreach
 *      { action: "outcome", id, outcome, note }  record a reply, agreement, decline or no response for a sent message
 *      { action: "record_contact", providerId, domain, basis, kind, value, sourceUrl }  record the provider's official domain (verified, with your stated basis) and a partnership contact found on its own website
 */
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assess"), providerId: z.string().regex(/^provider:[a-z0-9][a-z0-9:_-]{0,80}$/) }).strict(),
  z.object({ action: z.literal("assess_all") }).strict(),
  z.object({ action: z.literal("draft"), dossierId: z.string().uuid(), widgetKey: z.string().regex(/^pk_[a-z0-9]{12}$/).optional() }).strict(),
  z.object({
    action: z.literal("record_contact"),
    providerId: z.string().regex(/^provider:[a-z0-9][a-z0-9:_-]{0,80}$/),
    domain: z.string().toLowerCase().regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/),
    basis: z.string().trim().min(15).max(400),
    kind: z.enum(["email", "form_url", "phone"]),
    value: z.string().trim().min(5).max(254),
    sourceUrl: z.string().trim().regex(/^https:\/\/\S+$/).max(500),
  }).strict(),
  z.object({ action: z.literal("outcome"), id: z.string().uuid(), outcome: z.enum(["replied", "agreed", "declined", "no_response"]), note: z.string().max(500).default("") }).strict(),
]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  try {
    const rpc = await leadsRpc();
    const [queue, log, counts] = await Promise.all([listQueue(rpc), outreachLog(rpc), pipeline(rpc)]);
    return json({ ok: true, queue, log, pipeline: counts });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body, 4_096);
  if (!b.ok) return b.response;
  const d = b.data;
  try {
    const rpc = await leadsRpc();
    const opps = getOpportunities();
    switch (d.action) {
      case "assess": {
        const provider = candidateProviders(opps, DEMO_TODAY).find((c) => c.id === d.providerId);
        if (!provider) return json({ ok: false, error: "not_a_candidate" }, 422);
        const r = await assessProvider(rpc, opps, provider, DEMO_TODAY, a.admin.email);
        return json({ ok: true, dossier: r.dossier, recorded: r.recorded });
      }
      case "assess_all":
        return json({ ok: true, summary: await assessAll(rpc, opps, DEMO_TODAY, a.admin.email) });
      case "draft": {
        const r = await draftFromDossier(rpc, opps, SITE_URL, DEMO_TODAY, { dossierId: d.dossierId, actor: a.admin.email, widgetKey: d.widgetKey });
        return r.ok ? json({ ...r }, 201) : json({ ok: false, error: r.error }, 422);
      }
      case "record_contact": {
        try {
          const ids = await recordOfficialContact(guardRpc(await serviceRpc(), SOURCE_RPC), d, a.admin.email);
          return json({ ok: true, ...ids }, 201);
        } catch (e) {
          // The source network's own constraints (shape, https source page, one verified owner per domain) are the validation; say so plainly.
          const m = e instanceof Error ? e.message : "";
          if (/provider_(contacts|domains)_|duplicate key|verification needs|Unknown provider/.test(m)) return json({ ok: false, error: "contact_rejected", detail: m.slice(0, 160) }, 422);
          throw e;
        }
      }
      case "outcome":
        return json({ ok: true, result: await recordOutcome(rpc, d.id, d.outcome, d.note, a.admin.email) });
    }
  } catch (e) {
    return failure(e);
  }
}
