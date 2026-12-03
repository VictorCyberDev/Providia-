/** Pure country and consent gate. This module never reads IP, cookies, or user metadata. */
export interface CountryConfirmationInput {
  country?: unknown;
  countrySource?: unknown;
  terms?: unknown;
  termsVersion?: unknown;
}

export type ConfirmationError = "invalid-country" | "unconfirmed-country" | "terms-required";
export type CountryConfirmationResult = { ok: true; country: string } | { ok: false; reason: ConfirmationError };

/** `supportedCountries` must come from the canonical country selector / calling-code dataset. */
export function validateCountryConfirmation(input: CountryConfirmationInput | null, supportedCountries: readonly string[]): CountryConfirmationResult {
  const country = input && typeof input.country === "string" ? input.country : "";
  if (!/^[A-Z]{2}$/.test(country) || !supportedCountries.includes(country)) return { ok: false, reason: "invalid-country" };
  if (input?.countrySource !== "manual") return { ok: false, reason: "unconfirmed-country" };
  if (input?.terms !== true) return { ok: false, reason: "terms-required" };
  return { ok: true, country };
}

/** A Google account's existence is not proof that signup was completed. */
export function needsGoogleCompletion(profile: { country?: unknown; country_confirmed_at?: unknown; signup_terms_accepted_at?: unknown } | null, legacyAccount: boolean): boolean {
  if (legacyAccount) return false; // existing users remain able to sign in during non-destructive remediation
  return !profile || typeof profile.country !== "string" || !/^[A-Z]{2}$/.test(profile.country)
    || !profile.country_confirmed_at || !profile.signup_terms_accepted_at;
}

/** Transaction boundary that is testable without a database; never writes rejected input. */
export async function persistCountryConfirmation(
  input: CountryConfirmationInput | null,
  supportedCountries: readonly string[],
  write: (country: string) => Promise<boolean>,
  requiredTermsVersion?: string,
): Promise<{ ok: true; country: string } | { ok: false; reason: ConfirmationError | "terms-version-changed" | "unavailable" }> {
  const valid = validateCountryConfirmation(input, supportedCountries);
  if (!valid.ok) return valid;
  if (requiredTermsVersion !== undefined && input?.termsVersion !== requiredTermsVersion) {
    return { ok: false, reason: "terms-version-changed" };
  }
  try {
    if (!(await write(valid.country))) return { ok: false, reason: "unavailable" };
  } catch { return { ok: false, reason: "unavailable" }; }
  return valid;
}

/** Preserve original consent audit time on retry. Only a deliberate country
 * change updates the country confirmation time; a transient network retry does
 * not turn into another signup.
 */
export function confirmationTimestamps(
  existing: {
    country?: string | null;
    country_confirmed_at?: string | null;
    signup_terms_accepted_at?: string | null;
  } | null,
  country: string,
  when: string,
) {
  return {
    country_confirmed_at: existing?.country === country && existing.country_confirmed_at
      ? existing.country_confirmed_at : when,
    signup_terms_accepted_at: existing?.signup_terms_accepted_at || when,
  };
}
