import { buildDashboard, transitionAllowedFor, type AmbassadorStatus, type RawDashboard } from "@/domain/partners/ambassador";
import { CAMPAIGN, isChannel } from "@/domain/partners/attribution";
import { call, type Rpc } from "./rpc";

/**
 * Campus ambassadors, server side (M23). The ambassador is always resolved from the verified session; nothing in a request names whose
 * dashboard to read. The dashboard goes through buildDashboard() (k-anonymity re-check and complementary suppression) before it leaves.
 */
export interface Overview {
  applied: boolean;
  ambassadorId?: string;
  status?: AmbassadorStatus;
  institution?: string;
  appliedAt?: string;
  campaigns?: Array<{ slug: string; name: string; description: string; startsOn: string | null; endsOn: string | null }>;
  resources?: Array<{ slug: string; kind: string; title: string; version: number; body: string; assetUrl: string | null }>;
  links?: Array<{ code: string; channel: string; campaign: string }>;
}

export const overview = (rpc: Rpc, userId: string) => call<Overview>(rpc, "ambassador_overview", { p_user: userId });

export async function applyAsAmbassador(rpc: Rpc, userId: string, input: { institution: string; country?: string; motivation?: string }) {
  const institution = input.institution.trim();
  if (institution.length < 2 || institution.length > 160) return { ok: false as const, error: "bad_institution" };
  const country = (input.country ?? "").trim();
  if (country && !/^[A-Za-z]{2}$/.test(country)) return { ok: false as const, error: "bad_country" };
  const motivation = (input.motivation ?? "").trim();
  if (motivation.length > 800) return { ok: false as const, error: "bad_motivation" };
  const r = await call<{ ambassadorId: string; status: AmbassadorStatus; created: boolean }>(rpc, "ambassador_apply", { p_user: userId, p_institution: institution, p_country: country.toUpperCase(), p_motivation: motivation });
  return { ok: true as const, ...r };
}

/** The ambassador moves their own record only where the graph allows a self move; everything else is an admin decision. */
export async function selfTransition(rpc: Rpc, userId: string, to: AmbassadorStatus) {
  const o = await overview(rpc, userId);
  if (!o.applied || !o.status) return { ok: false as const, error: "not_found" };
  if (!transitionAllowedFor(o.status, to, "self")) return { ok: false as const, error: "bad_transition" };
  if (!o.ambassadorId) return { ok: false as const, error: "not_found" };
  await call(rpc, "ambassador_transition", { p_id: o.ambassadorId, p_to: to, p_actor: "self", p_note: null });
  return { ok: true as const, status: to };
}

export async function createAmbassadorLink(rpc: Rpc, userId: string, input: { campaign: string; channel?: string }) {
  if (!CAMPAIGN.test(input.campaign) || !input.campaign) return { ok: false as const, error: "bad_campaign" };
  const channel = input.channel ?? "campus";
  if (!isChannel(channel)) return { ok: false as const, error: "bad_channel" };
  const r = await call<{ code: string; created: boolean }>(rpc, "ambassador_link_create", { p_user: userId, p_campaign: input.campaign, p_channel: channel });
  return { ok: true as const, ...r };
}

export async function dashboardFor(rpc: Rpc, userId: string) {
  return buildDashboard(await call<RawDashboard>(rpc, "ambassador_dashboard", { p_user: userId }));
}

export const adminList = (rpc: Rpc, status?: string) => call<unknown[]>(rpc, "ambassador_admin_list", { p_status: status ?? null });
export const adminTransition = (rpc: Rpc, id: string, to: AmbassadorStatus, actor: string, note?: string) => call(rpc, "ambassador_transition", { p_id: id, p_to: to, p_actor: actor, p_note: note ?? null });
