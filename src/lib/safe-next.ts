/**
 * The only way a "return to" path from a query string may become a navigation target. Pure, so it is unit-tested.
 *
 * A same-site path starts with exactly one "/" followed by something that is not "/" or "\": browsers treat "/\host" as "//host" for
 * http(s) URLs, so "/\evil.example" navigates off-site. Control characters are refused too (URL parsers strip tab, CR and LF, which can
 * turn "/\t/evil.example" into "//evil.example"), as is anything that does not resolve back to the same origin.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/app"): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 2000) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
  try {
    const base = "https://providia.invalid";
    if (new URL(next, base).origin !== base) return fallback;
  } catch {
    return fallback;
  }
  return next;
}
