import { API_CORS_HEADERS, checkRateLimit, clientKey, handleApiRequest, rateLimitHeaders, tooManyRequests, type ApiResult } from "./api";
import { liveSwitch } from "./flags";
import { getPublicIndex } from "./public-index";

/** Shared by the /api/public/v1 route files: rate limit, then the pure handler, then a Response. */
export async function servePublicApi(request: Request, segments: string[]): Promise<Response> {
  const now = Date.now();
  const limit = checkRateLimit(clientKey(request.headers), now);
  const result: ApiResult = limit.allowed ? handleApiRequest(request, segments, await getPublicIndex(), liveSwitch()) : tooManyRequests(limit, now);
  const headers = new Headers({ ...result.headers, ...rateLimitHeaders(limit, now), "x-content-type-options": "nosniff" });
  if (result.status === 429) headers.set("retry-after", String(Math.max(1, Math.ceil((limit.resetAt - now) / 1000))));
  return new Response(result.status === 304 ? null : JSON.stringify(result.body), { status: result.status, headers });
}

export const optionsResponse = () =>
  new Response(null, { status: 204, headers: { ...API_CORS_HEADERS, "access-control-allow-methods": "GET, HEAD, OPTIONS", "access-control-max-age": "86400" } });
