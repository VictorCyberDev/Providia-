/** Pure server policy. A user-editable profiles row cannot authorize signup. */
export type SignupAccess = "legacy" | "complete" | "incomplete" | "unavailable";
export type ConfirmedSignup = {
  country?: unknown;
  country_confirmed_at?: unknown;
  signup_terms_accepted_at?: unknown;
};

export function decideSignupAccess(
  exempt: boolean,
  confirmation: ConfirmedSignup | null,
): Exclude<SignupAccess, "unavailable"> {
  if (exempt) return "legacy";
  if (!confirmation || typeof confirmation.country !== "string"
      || !/^[A-Z]{2}$/.test(confirmation.country)
      || typeof confirmation.country_confirmed_at !== "string"
      || typeof confirmation.signup_terms_accepted_at !== "string"
      || !Number.isFinite(Date.parse(confirmation.country_confirmed_at))
      || !Number.isFinite(Date.parse(confirmation.signup_terms_accepted_at)))
    return "incomplete";
  return "complete";
}
