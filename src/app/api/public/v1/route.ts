import { optionsResponse, servePublicApi } from "@/lib/discovery/api-route";

export const dynamic = "force-dynamic";

/** GET /api/public/v1: the collection index. See docs/DISCOVERY.md and /api/public/v1/openapi.json. */
export async function GET(request: Request) {
  return servePublicApi(request, []);
}
export const OPTIONS = optionsResponse;
