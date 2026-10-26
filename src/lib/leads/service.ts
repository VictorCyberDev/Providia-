import type { Opportunity } from "@/data/types";
import { qualify, type Dossier } from "@/domain/leads/qualification";
import { composeOutreach } from "@/domain/partners/outreach";
import { call, type Rpc } from "@/lib/partners/rpc";
import { candidateProviders, catalogueSummary, gatherFacts } from "./facts";

/** Server side of lead qualification: assess, record, and draft. A draft can only come from a qualified dossier; the database enforces it too. */
export interface QueueItem {
  dossierId: string; providerId: string; providerName: string; state: Dossier["state"]; reason: string; score: number; offer: string | null;
  conversion: Dossier["conversion"]; criteria: Dossier["criteria"]; evidence: Dossier["evidence"]; questions: string[]; assessedAt: string; assessedBy: string;
  outreach: { id: string; status: string; approvalState: string; subject: string | null; body: string | null; contentHash: string | null; sentAt: string | null; repliedAt: string | null } | null;
}

export const listQueue = (rpc: Rpc) => call<QueueItem[]>(rpc, "leads_queue", { p_limit: 200 });
export const outreachLog = (rpc: Rpc) => call<unknown[]>(rpc, "leads_outreach_log", { p_days: 90, p_limit: 200 });
export const pipeline = (rpc: Rpc) => call<Record<string, unknown>>(rpc, "leads_pipeline", {});

export async function assessProvider(rpc: Rpc, opps: Opportunity[], provider: { id: string; name: string }, today: string, actor: string): Promise<{ dossier: Dossier; recorded: { dossierId: string; state: string } }> {
  const facts = await gatherFacts(rpc, opps, provider, today);
  const dossier = qualify(facts);
  const recorded = await call<{ dossierId: string; state: string }>(rpc, "leads_record_dossier", {
    p_provider: dossier.providerId, p_contact: dossier.contactId, p_state: dossier.state, p_reason: dossier.reason, p_score: dossier.score, p_criteria: dossier.criteria,
    p_evidence: dossier.evidence, p_questions: dossier.questions, p_offer: dossier.offer, p_conversion: dossier.conversion, p_actor: actor,
  });
  return { dossier, recorded };
}

/** Assess every provider with a verified open opportunity open to our audience. One without a recorded official contact comes out as needs research, which is the to-do list. */
export async function assessAll(rpc: Rpc, opps: Opportunity[], today: string, actor: string, limit = 200) {
  const candidates = candidateProviders(opps, today).slice(0, limit);
  const summary = { assessed: 0, qualified: 0, needs_research: 0, not_now: 0, not_a_fit: 0, failed: 0 };
  for (const c of candidates) {
    try {
      const { dossier } = await assessProvider(rpc, opps, c, today, actor);
      summary.assessed++;
      summary[dossier.state]++;
    } catch {
      summary.failed++;
    }
  }
  return summary;
}

/** Draft from a qualified dossier. The offer and contact come from the dossier; the text comes from the real facts at this moment. */
export async function draftFromDossier(rpc: Rpc, opps: Opportunity[], siteUrl: string, today: string, input: { dossierId: string; actor: string; widgetKey?: string }) {
  const item = (await listQueue(rpc)).find((x) => x.dossierId === input.dossierId);
  if (!item) return { ok: false as const, error: "dossier_not_current" };
  if (item.state !== "qualified" || !item.offer) return { ok: false as const, error: "dossier_not_qualified" };
  const { catalogue } = catalogueSummary(opps, item.providerId, today);
  const draft = composeOutreach(item.offer as never, { providerName: item.providerName, verifiedListings: catalogue.verifiedOpen, lastVerified: catalogue.lastVerified, siteUrl, widgetKeyExample: input.widgetKey });
  const r = await call<{ outreachId: string; contentHash: string }>(rpc, "leads_draft_outreach", { p_dossier: input.dossierId, p_subject: draft.subject, p_body: draft.body, p_actor: input.actor });
  return { ok: true as const, outreachId: r.outreachId, contentHash: r.contentHash, subject: draft.subject, body: draft.body };
}

export const recordOutcome = (rpc: Rpc, id: string, outcome: string, note: string, actor: string) => call(rpc, "leads_record_outcome", { p_outreach: id, p_outcome: outcome, p_note: note, p_actor: actor });

/**
 * A person records what they found on the provider's own website: the official domain (verified with a stated basis) and a partnership contact.
 * The source-network functions and their constraints decide what is acceptable (a contact from the provider's website needs an https source page,
 * an email must sit under a verified domain before it can be used). Verification is an editorial act and always carries who did it and why.
 */
export const SOURCE_RPC = ["source_register_provider_domain", "source_set_domain_verification", "source_add_provider_contact"] as const;
export async function recordOfficialContact(rpc: Rpc, i: { providerId: string; domain: string; basis: string; kind: "email" | "form_url" | "phone"; value: string; sourceUrl: string }, actor: string) {
  const domainId = await call<number>(rpc, "source_register_provider_domain", { p_provider_id: i.providerId, p_domain: i.domain, p_kind: "primary", p_actor_ref: actor });
  await call(rpc, "source_set_domain_verification", { p_domain_id: domainId, p_state: "verified", p_actor_ref: actor, p_basis: i.basis });
  const contactId = await call<number>(rpc, "source_add_provider_contact", { p_provider_id: i.providerId, p_purpose: "partnership", p_kind: i.kind, p_value: i.value, p_obtained_via: "provider_website", p_source_url: i.sourceUrl, p_actor_ref: actor });
  return { domainId, contactId };
}
