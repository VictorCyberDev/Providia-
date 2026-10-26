import { composeOutreach, contentHash, UTILITIES, type Utility } from "@/domain/partners/outreach";
import { escapeHtml } from "@/domain/partners/widgets";
import { call, type Rpc } from "./rpc";

/**
 * Partner outreach, server side (M24). Nothing leaves without a human approval of the exact text, and the database refuses an unapproved
 * send even if this code were wrong. Sending has two modes: DRY RUN (the default: renders what would be sent, changes nothing) and LIVE,
 * which needs PARTNER_OUTREACH_SEND=1 and goes through the existing email infrastructure (src/lib/notify.ts).
 *
 * Order of a live send: pre-flight (approval of the exact text + every blocker, in SQL) -> email -> record as sent. If the email fails nothing is recorded as sent.
 */
export interface Target { provider_id: string; provider_slug: string; provider_name: string; contact_id: number; contact_kind: "email" | "form_url" | "phone"; partner_id: string | null }
export interface QueueRow {
  id: string; partner: string; providerId: string | null; topic: string; utility: Utility | null; channel: string; status: string;
  approvalState: "draft" | "approved" | "rejected"; approvedBy: string | null; contentHash: string | null; subject: string | null; body: string | null;
  contact: string | null; dispatch: string | null; sentAt: string | null; createdAt: string;
}

export type Mailer = (m: { from: string; to: string; subject: string; html: string }) => Promise<boolean>;

export interface CatalogueFacts {
  /** Verified, open listings for a provider id. Honest zero when none or when the provider cannot be matched by identity. */
  listingsFor(providerId: string): { count: number; lastVerified: string | null };
}

const channelFor = (kind: Target["contact_kind"]) => (kind === "email" ? "email" : kind === "form_url" ? "form" : "call");

export const listTargets = (rpc: Rpc, limit = 50) => call<Target[]>(rpc, "partners_eligible_targets", { p_limit: limit });
export const listQueue = (rpc: Rpc, limit = 100) => call<QueueRow[]>(rpc, "partners_outreach_queue", { p_limit: limit });

/** Draft utility-led outreach for one ELIGIBLE target. A provider that is not on the eligible list cannot be drafted for. */
export async function draftOutreach(rpc: Rpc, facts: CatalogueFacts, siteUrl: string, input: { providerId: string; utility: string; actor: string; widgetKey?: string }) {
  if (!(UTILITIES as readonly string[]).includes(input.utility)) return { ok: false as const, error: "bad_utility" };
  const targets = await listTargets(rpc, 200);
  const t = targets.find((x) => x.provider_id === input.providerId);
  if (!t) return { ok: false as const, error: "not_eligible" };
  const partnerId = t.partner_id ?? (await call<string>(rpc, "partners_ensure_partner", { p_provider: t.provider_id }));
  const l = facts.listingsFor(t.provider_id);
  const draft = composeOutreach(input.utility as Utility, { providerName: t.provider_name, verifiedListings: l.count, lastVerified: l.lastVerified, siteUrl, widgetKeyExample: input.widgetKey });
  const r = await call<{ outreachId: string; contentHash: string }>(rpc, "partners_draft_outreach", {
    p_partner: partnerId, p_contact: t.contact_id, p_channel: channelFor(t.contact_kind), p_topic: draft.topic, p_utility: draft.utility, p_subject: draft.subject, p_body: draft.body, p_actor: input.actor,
  });
  return { ok: true as const, outreachId: r.outreachId, contentHash: r.contentHash, subject: draft.subject, body: draft.body };
}

export const approveOutreach = (rpc: Rpc, id: string, actor: string, hash: string) => call(rpc, "partners_approve_outreach", { p_outreach: id, p_actor: actor, p_hash: hash });
export const rejectOutreach = (rpc: Rpc, id: string, actor: string) => call(rpc, "partners_reject_outreach", { p_outreach: id, p_actor: actor });
export const suppress = (rpc: Rpc, scope: "provider" | "domain" | "contact", value: string, reason: string, actor: string) => call(rpc, "partners_add_suppression", { p_scope: scope, p_value: value, p_reason: reason, p_actor: actor });

interface Preflight { ok: boolean; reason?: string; to?: string; channel?: string; subject?: string; body?: string; contentHash?: string }

/** Plain text to HTML for an email body: every character escaped, paragraphs preserved. */
export const textToHtml = (text: string): string => text.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");

export type DispatchResult =
  | { mode: "dry_run"; sent: false; wouldSendTo: string; subject: string; body: string; contentHash: string }
  | { mode: "export"; sent: false; to: string; subject: string; body: string; contentHash: string }
  | { mode: "email"; sent: true }
  | { mode: "refused" | "failed"; sent: false; reason: string };

export const liveSendEnabled = (env: Record<string, string | undefined> = process.env): boolean => env.PARTNER_OUTREACH_SEND === "1";

/**
 * dry_run: nothing changes. export: an approved bundle for a person to send by hand (records only an export timestamp; they confirm the send
 * afterwards with `manual`). email: live send through the mailer, only when PARTNER_OUTREACH_SEND=1.
 */
export async function dispatchOutreach(rpc: Rpc, o: { id: string; mode: "dry_run" | "export" | "email"; actor: string; mailer?: Mailer; env?: Record<string, string | undefined>; from?: string }): Promise<DispatchResult> {
  const pre = await call<Preflight>(rpc, "partners_send_preflight", { p_outreach: o.id });
  if (!pre.ok || !pre.to || !pre.subject || !pre.body || !pre.contentHash) return { mode: "refused", sent: false, reason: pre.reason ?? "refused" };
  // The text that was approved is the text that goes: re-derive the hash here too (the database compares it as well).
  if (contentHash(pre.subject, pre.body) !== pre.contentHash) return { mode: "refused", sent: false, reason: "content_changed" };
  if (o.mode === "dry_run") return { mode: "dry_run", sent: false, wouldSendTo: pre.to, subject: pre.subject, body: pre.body, contentHash: pre.contentHash };
  if (o.mode === "export") {
    await call(rpc, "partners_mark_dispatched", { p_outreach: o.id, p_mode: "export", p_message_id: null, p_actor: o.actor });
    return { mode: "export", sent: false, to: pre.to, subject: pre.subject, body: pre.body, contentHash: pre.contentHash };
  }
  if (!liveSendEnabled(o.env)) return { mode: "refused", sent: false, reason: "live_send_disabled" };
  if (pre.channel !== "email" || !o.mailer) return { mode: "refused", sent: false, reason: pre.channel !== "email" ? "not_an_email_channel" : "no_mailer" };
  // Exclusive claim (PUB-01): the pre-flight above is only a read, so two concurrent dispatches could both pass it. The database lets exactly one
  // caller through; the loser must not email. The claim is re-checked in partners_mark_dispatched.
  const claim = await call<Preflight>(rpc, "partners_claim_send", { p_outreach: o.id, p_actor: o.actor });
  if (!claim.ok || !claim.to || !claim.subject || !claim.body || !claim.contentHash) return { mode: "refused", sent: false, reason: claim.reason ?? "refused" };
  if (contentHash(claim.subject, claim.body) !== claim.contentHash) {
    await call(rpc, "partners_release_send_claim", { p_outreach: o.id, p_reason: "content_changed" });
    return { mode: "refused", sent: false, reason: "content_changed" };
  }
  let ok = false;
  try {
    ok = await o.mailer({ from: o.from ?? "Providia <partnerships@providia.app>", to: claim.to, subject: claim.subject, html: textToHtml(claim.body) });
  } catch {
    // The outcome is unknown (the provider may have accepted it): keep the claim so nothing is ever sent twice; a person confirms with "confirm_sent".
    return { mode: "failed", sent: false, reason: "mailer_outcome_unknown" };
  }
  if (!ok) {
    await call(rpc, "partners_release_send_claim", { p_outreach: o.id, p_reason: "mailer_not_accepted" });
    return { mode: "failed", sent: false, reason: "mailer_failed" };
  }
  await call(rpc, "partners_mark_dispatched", { p_outreach: o.id, p_mode: "email", p_message_id: null, p_actor: o.actor });
  return { mode: "email", sent: true };
}

/** A person confirms they sent an exported message by hand. The database still requires the approval to be intact. */
export const confirmManualSend = (rpc: Rpc, id: string, actor: string) => call(rpc, "partners_mark_dispatched", { p_outreach: id, p_mode: "manual", p_message_id: null, p_actor: actor });
