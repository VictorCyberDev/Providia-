/** Shared text helpers for the channel compilers. Pure. */
export const ELLIPSIS = "…";

/** Cut at a word boundary so the result (with the ellipsis) fits `max` characters. Truncation can only drop text, never add any. */
export function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, Math.max(max - 1, 0));
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,;:.\-–—]+$/, "")}${ELLIPSIS}`;
}

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Social networks count every URL as 23 characters whatever its length. */
export const SOCIAL_URL_LENGTH = 23;
export function socialLength(text: string): number {
  return [...text.replace(/https?:\/\/[^\s<>"')\]]+/gi, "x".repeat(SOCIAL_URL_LENGTH))].length;
}

export const withUtm = (url: string, medium: string, campaign: string) => `${url}${url.includes("?") ? "&" : "?"}utm_source=providia&utm_medium=${medium}&utm_campaign=${campaign}`;
