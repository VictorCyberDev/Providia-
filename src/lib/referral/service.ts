import { CAMPAIGN, isChannel, normaliseCode, isInviteCode } from "@/domain/partners/attribution";
import { MOMENTS } from "@/domain/partners/moments";
import { call, type Rpc } from "@/lib/partners/rpc";

/**
 * Server-side referral operations (M23). Every function takes the narrow RPC door (src/lib/partners/rpc.ts) so tests can inject a fake and
 * production can only reach the allowlisted SQL functions. User ids always come from the verified session, never from a request body.
 */
export interface TrackedLinkInput { moment?: string; channel?: string; campaign?: string }
export type LinkResult = { ok: true; code: string; created: boolean } | { ok: false; error: "bad_moment" | "bad_channel" | "bad_campaign" };

export function validateLinkInput(i: TrackedLinkInput): { ok: true; moment: string; channel: string; campaign: string } | { ok: false; error: "bad_moment" | "bad_channel" | "bad_campaign" } {
  const moment = i.moment ?? "general";
  if (moment !== "general" && !(MOMENTS as readonly string[]).includes(moment)) return { ok: false, error: "bad_moment" };
  const channel = i.channel ?? "direct";
  if (!isChannel(channel)) return { ok: false, error: "bad_channel" };
  const campaign = i.campaign ?? "";
  if (!CAMPAIGN.test(campaign)) return { ok: false, error: "bad_campaign" };
  return { ok: true, moment, channel, campaign };
}

export async function createTrackedLink(rpc: Rpc, userId: string, input: TrackedLinkInput): Promise<LinkResult> {
  const v = validateLinkInput(input);
  if (!v.ok) return v;
  const r = await call<{ code: string; created: boolean }>(rpc, "referral_link_create", { p_owner: userId, p_moment: v.moment, p_channel: v.channel, p_campaign: v.campaign });
  return { ok: true, code: r.code, created: r.created };
}

/** Count an invite click (anonymous daily counter) and say whether the code is real. Never stores anything about the visitor. */
export async function registerVisit(rpc: Rpc, rawCode: string): Promise<{ code: string; valid: boolean }> {
  const code = normaliseCode(rawCode);
  if (!isInviteCode(code)) return { code, valid: false };
  const r = await call<{ valid: boolean }>(rpc, "referral_link_visit", { p_code: code });
  return { code, valid: r.valid === true };
}

export async function recordNetwork(rpc: Rpc, userId: string, networkHash: string | null) {
  if (!networkHash) return { recorded: false as const, reason: "no_network" };
  return call<{ recorded: boolean; held?: boolean; reason?: string | null }>(rpc, "referral_record_network", { p_referred: userId, p_hash: networkHash });
}

export interface EvaluationReport { examined: number; activated: number; rewarded: number; outcomes: number; held: number; errors: number }

/** The scheduled evaluation: re-run the deterministic rules for pending and activated accounts. Idempotent. */
export async function evaluateBatch(rpc: Rpc, limit = 500): Promise<EvaluationReport> {
  const ids = (await call<string[]>(rpc, "referral_evaluation_candidates", { p_limit: limit })) ?? [];
  const report: EvaluationReport = { examined: 0, activated: 0, rewarded: 0, outcomes: 0, held: 0, errors: 0 };
  for (const id of ids) {
    try {
      const r = await call<{ status: string; activatedNow?: boolean; rewardedNow?: boolean; outcomesRecorded?: string[] }>(rpc, "referral_evaluate", { p_referred: id });
      report.examined++;
      if (r.activatedNow) report.activated++;
      if (r.rewardedNow) report.rewarded++;
      report.outcomes += r.outcomesRecorded?.length ?? 0;
      if (r.status === "held") report.held++;
    } catch {
      report.errors++; // one bad row never stops the batch; the next run retries it
    }
  }
  return report;
}

export async function reviewReferral(rpc: Rpc, referredId: string, decision: "release" | "reject", actor: string) {
  return call<{ status: string }>(rpc, "referral_review", { p_referred: referredId, p_decision: decision, p_actor: actor });
}
