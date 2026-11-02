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

export interface AmbassadorApplicationInput {
  name?: string;
  email?: string;
  institution: string;
  country?: string;
  role: string;
  program?: string;
  profileUrl?: string;
  primaryChannel: string;
  audienceSize?: string;
  experience: string;
  motivation: string;
  first30Days: string;
  heardAbout?: string;
  source?: Record<string, string>;
}

export const overview = (rpc: Rpc, userId: string) => call<Overview>(rpc, "ambassador_overview", { p_user: userId });

export async function applyAsAmbassador(rpc: Rpc, userId: string, input: AmbassadorApplicationInput) {
  const name = (input.name ?? "").trim();
  const email = (input.email ?? "").trim().toLowerCase();
  const institution = input.institution.trim();
  const country = (input.country ?? "").trim();
  const role = input.role.trim();
  const program = (input.program ?? "").trim();
  const profileUrl = (input.profileUrl ?? "").trim();
  const primaryChannel = input.primaryChannel.trim();
  const audienceSize = (input.audienceSize ?? "").trim();
  const experience = input.experience.trim();
  const motivation = input.motivation.trim();
  const first30Days = input.first30Days.trim();
  const heardAbout = (input.heardAbout ?? "").trim();

  if (name.length < 2 || name.length > 160) return { ok: false as const, error: "bad_name" };
  if (email.length < 3 || email.length > 320 || !/^\S+@\S+\.\S+$/.test(email)) return { ok: false as const, error: "bad_email" };
  if (institution.length < 2 || institution.length > 160) return { ok: false as const, error: "bad_institution" };
  if (country.length > 80) return { ok: false as const, error: "bad_country" };
  if (role.length < 2 || role.length > 80) return { ok: false as const, error: "bad_role" };
  if (program.length > 160) return { ok: false as const, error: "bad_program" };
  if (profileUrl.length > 500) return { ok: false as const, error: "bad_profile_url" };
  if (primaryChannel.length < 2 || primaryChannel.length > 80) return { ok: false as const, error: "bad_channel" };
  if (audienceSize.length > 80) return { ok: false as const, error: "bad_audience" };
  if (experience.length < 20 || experience.length > 1200) return { ok: false as const, error: "bad_experience" };
  if (motivation.length < 20 || motivation.length > 800) return { ok: false as const, error: "bad_motivation" };
  if (first30Days.length < 20 || first30Days.length > 1200) return { ok: false as const, error: "bad_plan" };
  if (heardAbout.length > 120) return { ok: false as const, error: "bad_source" };

  const r = await call<{ ambassadorId: string; status: AmbassadorStatus; created: boolean }>(rpc, "ambassador_apply_v3", {
    p_user: userId,
    p_name: name,
    p_email: email,
    p_institution: institution,
    p_country: country,
    p_role: role,
    p_program: program,
    p_profile_url: profileUrl,
    p_primary_channel: primaryChannel,
    p_audience_size: audienceSize,
    p_experience: experience,
    p_motivation: motivation,
    p_first_30_days: first30Days,
    p_heard_about: heardAbout,
    p_source: input.source ?? {},
  });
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
