import { SIGNUP_TERMS_VERSION } from "./signup-terms-version.ts";
/** Pure server policy. A user-editable profiles row cannot authorize signup. */
export type SignupAccess = "legacy" | "complete" | "incomplete" | "unavailable";
export type ConfirmedSignup = {
  country?: unknown;
  country_confirmed_at?: unknown;
  signup_terms_accepted_at?: unknown;
  signup_terms_version?: unknown;
};

export function decideSignupAccess(
  exempt: boolean,
  confirmation: ConfirmedSignup | null,
  requiredTermsVersion: string = SIGNUP_TERMS_VERSION,
): Exclude<SignupAccess, "unavailable"> {
  if (exempt) return "legacy";
  if (!confirmation || typeof confirmation.country !== "string"
      || !/^[A-Z]{2}$/.test(confirmation.country)
      || typeof confirmation.country_confirmed_at !== "string"
      || typeof confirmation.signup_terms_accepted_at !== "string"
      || confirmation.signup_terms_version !== requiredTermsVersion
      || !Number.isFinite(Date.parse(confirmation.country_confirmed_at))
      || !Number.isFinite(Date.parse(confirmation.signup_terms_accepted_at)))
    return "incomplete";
  return "complete";
}
