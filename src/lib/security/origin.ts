/**
 * Cross-site request check for cookie-authenticated mutations. Pure and edge-safe.
 *
 * Browsers always send Origin on cross-site POST/PUT/PATCH/DELETE, and Sec-Fetch-Site on every modern request. A request whose Origin host
 * differs from the host the server was addressed on, whose Origin cannot be parsed (for example the opaque "null" origin of a sandboxed
 * frame), or that the browser itself labels cross-site is refused. Calls with neither header (curl, server to server, bearer-token
 * clients) are not browser-driven cross-site requests and pass; cookies are SameSite=Lax as well, so this is a second layer.
 */
export const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

export function isCrossSiteRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
      if (new URL(origin).host !== host) return true;
    } catch {
      return true;
    }
  }
  return request.headers.get("sec-fetch-site") === "cross-site";
}

/** True when this is a state-changing request that came from another site. Safe methods are never refused. */
export const isCrossSiteMutation = (request: Request): boolean => !SAFE_METHODS.has(request.method.toUpperCase()) && isCrossSiteRequest(request);
