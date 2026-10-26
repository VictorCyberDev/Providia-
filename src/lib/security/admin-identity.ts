/**
 * Who counts as an admin. Pure and edge-safe (no server imports) so the proxy, route handlers and tests share one rule.
 *
 * ADMIN_EMAILS is a list of addresses, so the address alone is only a claim: it is an admin only when the identity provider has CONFIRMED
 * that the account controls that address. Without this, an account that registers (or changes to) an admin address on a project where
 * email confirmation is off, or through a provider that does not verify email, would inherit admin rights.
 */
export interface IdentityLike {
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
}

export function adminEmailList(raw: string | undefined = process.env.ADMIN_EMAILS): string[] {
  return (raw ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isConfirmedAdmin(user: IdentityLike | null | undefined, list: string[] = adminEmailList()): boolean {
  if (!user?.email || !list.includes(user.email.toLowerCase())) return false;
  const confirmed = user.email_confirmed_at ?? user.confirmed_at ?? null;
  return typeof confirmed === "string" && Number.isFinite(Date.parse(confirmed));
}
