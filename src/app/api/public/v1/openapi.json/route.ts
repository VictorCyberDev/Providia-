import { CACHE_PUBLIC, API_CORS_HEADERS } from "@/lib/discovery/api";
import { liveSwitch } from "@/lib/discovery/flags";
import { buildOpenApi } from "@/lib/discovery/openapi";
import { SITE_URL } from "@/lib/config";

export const dynamic = "force-dynamic";

/** The OpenAPI 3 description of /api/public/v1, limited to the collections that are live. */
export function GET() {
  return new Response(JSON.stringify(buildOpenApi(SITE_URL, liveSwitch())), {
    headers: { ...API_CORS_HEADERS, "content-type": "application/vnd.oai.openapi+json; charset=utf-8", "cache-control": CACHE_PUBLIC },
  });
}
