import { adminDb } from "@/lib/collector/db";
import { decideSignupAccess, type SignupAccess } from "./signup-access-policy";
export { decideSignupAccess } from "./signup-access-policy";
export type { SignupAccess } from "./signup-access-policy";

/**
 * Authoritative account-completion decision. A private, service-only snapshot
 * made at migration time exempts pre-existing auth.users; new users need the
 * private completion ledger. Profiles.country and metadata are NOT trusted.
 *
 * Gate is deliberately OFF until migration 0140+0141, staging auth journeys and
 * an approved rollout have passed. No date-based legacy inference.
 */
export const signupGateEnabled = () => process.env.SIGNUP_COMPLETION_GATE === "1";

export async function signupAccessFor(userId: string): Promise<SignupAccess> {
  if (!signupGateEnabled()) return "legacy";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId))
    return "unavailable";
  try {
    const db = adminDb();
    const [legacy, confirmed] = await Promise.all([
      db.from("signup_legacy_exemptions").select("user_id").eq("user_id", userId).maybeSingle(),
      db.from("signup_country_confirmations")
        .select("country,country_confirmed_at,signup_terms_accepted_at,signup_terms_version").eq("user_id", userId).maybeSingle(),
    ]);
    if (legacy.error || confirmed.error) return "unavailable"; // no fail-open on storage outage
    return decideSignupAccess(!!legacy.data, confirmed.data);
  } catch { return "unavailable"; }
}
