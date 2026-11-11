/**
 * The ONE database door of the referral, ambassador, outreach and widget code (M23/M24). It can call a fixed allowlist of SQL functions
 * (migrations 0075-0079, all service_role-only) and nothing else: no table reads or writes, no other RPC. Two layers: this allowlist in
 * code, the grants in SQL (clients cannot execute any of them; asserted in tests/sql/partners-*.sql).
 *
 * Embed (widget) code gets the even narrower WIDGET_RPC: it can read a key's limits and increment an anonymous counter, nothing else.
 */
export interface RpcResult { data: unknown; error: { message: string; code?: string } | null }
export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;

export const WIDGET_RPC = ["widget_key_lookup", "widget_record_load"] as const;

export const REFERRAL_RPC = [
  "referral_link_create", "referral_link_visit", "referral_record_network", "referral_evaluate", "referral_evaluation_candidates", "referral_review",
  "referral_share_create", "referral_share_view", "referral_share_revoke", "referral_admin_held",
] as const;

export const AMBASSADOR_RPC = [
  "ambassador_apply", "ambassador_apply_v3", "ambassador_transition", "ambassador_link_create", "ambassador_dashboard", "ambassador_overview", "ambassador_admin_list",
  "ambassador_campaign_upsert", "ambassador_resource_save", "ambassador_resource_decide",
  "ambassador_program_profile", "ambassador_program_admin_snapshot",
  "ambassador_mission_submit", "ambassador_mission_review",
  // 0138: outbox worker, information requests, review read models
  "ambassador_notification_enqueue", "ambassador_notification_claim", "ambassador_notification_finish", "ambassador_notification_defer",
  "ambassador_notification_delivery_event", "ambassador_notification_resend", "ambassador_notification_summary", "ambassador_notification_alert", "ambassador_approval_invite_record",
  // 0139: provisioning, campaigns, resources, missions, commissions and payouts, notification administration, rank
  "ambassador_ensure_link", "ambassador_provision", "ambassador_provision_check", "ambassador_admin_campaigns", "ambassador_admin_resources",
  "ambassador_mission_template_upsert", "ambassador_mission_assign", "ambassador_admin_mission_templates", "ambassador_admin_missions",
  "ambassador_commission_approve", "ambassador_commission_clawback_resolve", "ambassador_earnings", "ambassador_payout_request", "ambassador_payout_decide", "ambassador_payout_mark_paid",
  "ambassador_payout_summary", "ambassador_admin_payouts", "ambassador_admin_commissions", "ambassador_commission_reconciliation",
  "ambassador_notification_suppress", "ambassador_email_allowed", "ambassador_notification_list", "ambassador_level_sweep",
  "ambassador_info_request_create", "ambassador_info_respond", "ambassador_admin_detail", "ambassador_provisioning",
] as const;

export const OUTREACH_RPC = [
  "partners_ensure_partner", "partners_eligible_targets", "partners_draft_outreach", "partners_approve_outreach", "partners_reject_outreach",
  "partners_mark_dispatched", "partners_add_suppression", "partners_outreach_queue", "partners_send_preflight",
  "partners_claim_send", "partners_release_send_claim",
] as const;

/** Lead qualification (migration 0114): the only way to draft outreach, plus the admin read models and the briefing helpers. */
export const LEADS_RPC = [
  "leads_provider_facts", "leads_record_dossier", "leads_draft_outreach", "leads_record_outcome", "leads_queue", "leads_outreach_log", "leads_pipeline",
  "briefing_interactions", "briefing_claim",
] as const;

/** Admin-only key management. Never reachable from the embed routes (those get WIDGET_RPC only). */
export const WIDGET_ADMIN_RPC = ["widget_key_create", "widget_key_set_status", "widget_key_admin_list"] as const;

export const ALL_PARTNERS_RPC = [...WIDGET_RPC, ...WIDGET_ADMIN_RPC, ...REFERRAL_RPC, ...AMBASSADOR_RPC, ...OUTREACH_RPC] as const;

export function guardRpc(inner: Rpc, allowed: readonly string[]): Rpc {
  const set = new Set(allowed);
  return (fn, args) => {
    if (!set.has(fn)) throw new Error(`partners: rpc ${fn} is not allowed`);
    return inner(fn, args);
  };
}

/** Service-role RPC against the real database. The service key never leaves the server. */
export async function serviceRpc(): Promise<Rpc> {
  const { adminDb } = await import("@/lib/collector/db");
  const db = adminDb();
  return async (fn, args) => {
    const { data, error } = await db.rpc(fn, args);
    return { data, error: error ? { message: error.message, code: error.code } : null };
  };
}

export const widgetRpc = async () => guardRpc(await serviceRpc(), WIDGET_RPC);
export const partnersRpc = async () => guardRpc(await serviceRpc(), ALL_PARTNERS_RPC);
/** Lead qualification has its own allowlist: it must not widen what the embed, referral and ambassador code can call. */
export const leadsRpc = async () => guardRpc(await serviceRpc(), LEADS_RPC);

export class PartnersDbError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/** Unwrap an RPC result or throw its message. */
export async function call<T = unknown>(rpc: Rpc, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) throw new PartnersDbError(error.message, error.code);
  return data as T;
}

/** `partners:<code>`, `growth:<code>` and `leads:<code>` raised by the SQL functions -> a stable machine code, or null for anything else. */
export function businessCode(e: unknown): string | null {
  const m = /^(?:partners|growth|leads):([a-z_]+)/.exec(e instanceof Error ? e.message : "");
  return m ? m[1]! : null;
}

export function statusForCode(code: string): number {
  if (code === "not_found") return 404;
  if (code === "bad_transition" || code === "outreach_already_open" || code === "content_changed") return 409;
  if (code === "link_cap" || code === "share_cap") return 429;
  if (code === "info_request_open" || code === "already_assigned" || code === "payout_open" || code === "payout_stale" || code === "payout_reference_conflict" || code === "nothing_to_pay") return 409;
  if (code === "earnings_locked" || code === "below_minimum" || code === "payout_required") return 422;
  if (code === "evidence_required") return 400;
  if (code === "actor_required" || code === "reason_required" || code === "bad_decision" || code === "bad_mode" || code === "bad_evidence" || code === "email_mismatch" || code === "email_unverified") return 400;
  return 422;
}
