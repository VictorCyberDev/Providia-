import { SIGNUP_TERMS_VERSION } from "./signup-terms-version.ts";
import type { SignupDraft } from "@/components/auth/signupDraft";

/**
 * Rehydrate an interrupted verified signup with the real auth provider.
 * The browser draft is NEVER identity proof and never supplies identity for
 * another account. Explicit optional consents cannot be inherited cross-user.
 */
export function verifiedCompletionDraft(
  previous: SignupDraft,
  verified: { email: string; name: string; isGoogle: boolean },
): SignupDraft {
  const email = verified.email.trim().toLowerCase();
  const sameUser = previous.email.trim().toLowerCase() === email;
  return {
    method: verified.isGoogle ? "google" : "email",
    country: sameUser ? previous.country : "",
    countrySource: sameUser ? previous.countrySource : "manual",
    fullName: verified.name.trim() || (sameUser ? previous.fullName : ""),
    email,
    phone: sameUser ? previous.phone : "",
    passwordHash: !verified.isGoogle && sameUser && previous.method === "email"
      ? previous.passwordHash : null,
    level: sameUser ? previous.level : "",
    isAdult: sameUser ? previous.isAdult : true,
    terms: sameUser && previous.termsVersion === SIGNUP_TERMS_VERSION && previous.terms === true,
    termsVersion: SIGNUP_TERMS_VERSION,
    optional: sameUser ? { ...previous.optional } : {
      personalise: false, aiProfile: false, anonImprove: false, reminders: false,
    },
    googleVerified: verified.isGoogle,
  };
}

/** Account switch starts clean. An explicit pre-OAuth country selection may
 * survive only when it was made before any email was associated with the draft. */
export function googleContinuationDraft(
  previous: SignupDraft,
  verified: { email: string; name: string },
): SignupDraft {
  const next = verifiedCompletionDraft(previous, { ...verified, isGoogle: true });
  if (!previous.email.trim() && previous.countrySource === "manual" && /^[A-Z]{2}$/.test(previous.country))
    return { ...next, country: previous.country, countrySource: "manual" };
  return next;
}
