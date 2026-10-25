import type { ShareCatalogue, ShareView, Moment, PrivateKey } from "@/domain/partners/moments";
import { buildSharePayload, resolveShareView } from "@/domain/partners/moments";
import { isChannel, CAMPAIGN } from "@/domain/partners/attribution";
import { call, type Rpc } from "@/lib/partners/rpc";

/**
 * Value-moment shares (M23), server side. The request says WHAT to share (a moment, public subjects, the private fields the member chose);
 * the server decides what is true:
 *  - public subjects (opportunity, course, role) must exist in the public catalogue and be shareable;
 *  - claims about the member's own progress are verified by the database (completion, enrolment, application) before they are stored;
 *  - the readiness band is COMPUTED here from the evidence ledger, never taken from the browser;
 *  - the stored payload contains only allow-listed keys (src/domain/partners/moments.ts, migration 0076).
 */
export interface ShareDeps {
  catalogue: ShareCatalogue & { shareableOpportunity(slug: string): boolean };
  /** Server-computed readiness label for the member and role, or null when it cannot be computed. */
  readinessBand(userId: string, roleId: string): Promise<string | null>;
}

export interface CreateShareRequest {
  moment: string;
  values: Record<string, unknown>;
  fields?: readonly string[];
  channel?: string;
  campaign?: string;
}
export type CreateShareResult =
  | { ok: true; token: string; linkCode: string }
  | { ok: false; error: string; detail?: string };

export async function createShare(rpc: Rpc, deps: ShareDeps, userId: string, req: CreateShareRequest): Promise<CreateShareResult> {
  const channel = req.channel ?? "share";
  if (!isChannel(channel)) return { ok: false, error: "bad_channel" };
  const campaign = req.campaign ?? "";
  if (!CAMPAIGN.test(campaign)) return { ok: false, error: "bad_campaign" };

  // The band is never accepted from the request: when the member chose to share it, the server computes it.
  const values = { ...req.values };
  if (req.moment === "readiness_diagnosis" && (req.fields ?? []).includes("band")) {
    const role = typeof values.role === "string" ? values.role : "";
    const band = role ? await deps.readinessBand(userId, role) : null;
    if (!band) return { ok: false, error: "claim_unverified", detail: "band" };
    values.band = band;
  } else if (req.moment === "readiness_diagnosis") {
    delete values.band;
  }

  const built = buildSharePayload({ moment: req.moment, values, fields: req.fields });
  if (!built.ok) return { ok: false, error: built.error, detail: built.detail };

  // Public subjects must exist and be shareable. A slug that does not resolve is refused, not stored.
  const p = built.payload;
  const slugs = [...(p.opportunities ?? []), ...(p.opportunity ? [p.opportunity] : [])];
  for (const s of slugs) if (!deps.catalogue.shareableOpportunity(s)) return { ok: false, error: "unknown_subject", detail: "opportunity" };
  if (p.course && !deps.catalogue.course(p.course)) return { ok: false, error: "unknown_subject", detail: "course" };
  if (p.role && !deps.catalogue.role(p.role)) return { ok: false, error: "unknown_subject", detail: "role" };

  const r = await call<{ token: string; linkCode: string }>(rpc, "referral_share_create", {
    p_owner: userId, p_moment: built.moment satisfies Moment, p_payload: built.payload, p_fields: built.fields satisfies PrivateKey[], p_channel: channel, p_campaign: campaign,
  });
  return { ok: true, token: r.token, linkCode: r.linkCode };
}

/** What the public share page renders. Null for an unknown, revoked or expired token (the page then 404s). */
export async function loadShare(rpc: Rpc, catalogue: ShareCatalogue, token: string): Promise<{ view: ShareView; linkCode: string | null } | null> {
  const raw = await call<{ moment: string; payload: Record<string, unknown>; fields: string[]; linkCode: string | null } | null>(rpc, "referral_share_view", { p_token: token });
  if (!raw) return null;
  const view = resolveShareView(raw.moment, raw.payload, raw.fields, catalogue);
  return view ? { view, linkCode: raw.linkCode } : null;
}

export async function revokeShare(rpc: Rpc, userId: string, token: string): Promise<boolean> {
  return (await call<boolean>(rpc, "referral_share_revoke", { p_owner: userId, p_token: token })) === true;
}
