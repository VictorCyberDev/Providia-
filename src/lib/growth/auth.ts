import { createHash, timingSafeEqual } from "node:crypto";

/** The operator token must be long and random; anything shorter is treated as "not configured" so a weak value can never open the API. */
export const MIN_TOKEN_LENGTH = 32;

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/**
 * Constant-time check of "Authorization: Bearer <token>" against GROWTH_OPERATOR_TOKEN. Both sides are hashed first, so the
 * comparison is fixed-length and leaks neither the token's length nor how many leading characters matched.
 * Returns false (callers answer 404) when the token is unset, too short, missing or wrong.
 */
export function operatorTokenOk(authorization: string | null | undefined, expected: string | undefined = process.env.GROWTH_OPERATOR_TOKEN): boolean {
  if (!expected || expected.length < MIN_TOKEN_LENGTH) return false;
  const m = /^Bearer (\S+)$/.exec(authorization ?? "");
  const given = m?.[1] ?? "";
  const ok = timingSafeEqual(digest(given), digest(expected));
  return ok && given.length > 0;
}

/** Same check for the cron routes, which use the project-wide CRON_SECRET (the same convention as /api/cron/[job]). */
export function cronSecretOk(authorization: string | null | undefined, expected: string | undefined = process.env.CRON_SECRET): boolean {
  if (!expected) return false;
  return timingSafeEqual(digest(authorization ?? ""), digest(`Bearer ${expected}`));
}
