import { adminDb } from "@/lib/collector/db";

/**
 * Authoritative account-completion decision. A private, service-only snapshot
 * made at migration time exempts pre-existing auth.users; new users need the
 * private completion ledger. Profiles.country and metadata are NOT trusted.
 *
 * Gate is deliberately OFF until migration 0140+0141, staging auth journeys and
 * an approved rollout have passed. No date-based legacy inference.
 */
export type SignupAccess = "legacy" | "complete" | "incomplete" | "unavailable";
export const signupGateEnabled = () => process.env.SIGNUP_COMPLETION_GATE === "1";

export function decideSignupAccess(
  exempt: boolean,
  confirmation: { country?: unknown; signup_terms_accepted_at?: unknown; country_confirmed_at?: unknown } | null,
): Exclude<SignupAccess, "unavailable"> {
  if (exempt) return "legacy";
  if (!confirmation || typeof confirmation.country !== "string" || !/^[A-Z]{2}$/.test(confirmation.country)
      || !confirmation.signup_terms_accepted_at || !confirmation.country_confirmed_at) return "incomplete";
  return "complete";
}

export async function signupAccessFor(userId: string): Promise<SignupAccess> {
  if (!signupGateEnabled()) return "legacy";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId))
    return "unavailable";
  try {
    const db = adminDb();
    const [legacy, confirmed] = await Promise.all([
      db.from("signup_legacy_exemptions").select("user_id").eq("user_id", userId).maybeSingle(),
      db.from("signup_country_confirmations")
        .select("country,country_confirmed_at,signup_terms_accepted_at").eq("user_id", userId).maybeSingle(),
    ]);
    if (legacy.error || confirmed.error) return "unavailable"; // no fail-open on storage outage
    return decideSignupAccess(!!legacy.data, confirmed.data);
  } catch { return "unavailable"; }
}
