/**
 * Opportunity Passport: the public-safe object a user can share. Only aggregates and the user's chosen display name leave the account.
 * Never included: email, full name unless chosen, institution, exact country, documents, grades, application contents.
 */
export interface PassportInput {
  displayName: string | null;
  readiness: number;
  matches: number;
  strongMatches: number;
  closingSoon: number;
  topCategory: string | null;
  improvementArea: string | null;
}
export interface PassportPayload {
  v: 1;
  displayName: string | null;
  readiness: number;
  matches: number;
  strongMatches: number;
  closingSoon: number;
  topCategory: string | null;
  improvementArea: string | null;
}

const safeText = (s: string | null, max: number) => {
  const t = (s ?? "").replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
  return t && !/@|https?:|www\./i.test(t) ? t : null;
};
const int = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(Number.isFinite(n) ? n : 0)));

export function buildPassport(i: PassportInput): PassportPayload {
  const name = safeText(i.displayName, 24);
  const matches = int(i.matches, 5000);
  return {
    v: 1,
    // First name only, from whatever the user typed: "Ada Lovelace" is shown as "Ada".
    displayName: name ? name.split(" ")[0]!.slice(0, 24) : null,
    readiness: int(i.readiness, 100),
    matches,
    strongMatches: Math.min(int(i.strongMatches, 5000), matches),
    closingSoon: Math.min(int(i.closingSoon, 5000), matches),
    topCategory: safeText(i.topCategory, 40),
    improvementArea: safeText(i.improvementArea, 60),
  };
}

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export function newSlug(random: (n: number) => Uint8Array): string {
  return Array.from(random(16), (b) => ALPHABET[b % ALPHABET.length]).join("");
}
