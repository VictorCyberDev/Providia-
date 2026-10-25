import { optionsResponse, servePublicApi } from "@/lib/discovery/api-route";

export const dynamic = "force-dynamic";

/** GET /api/public/v1/<collection>?page=&page_size=&updated_since= */
export async function GET(request: Request, { params }: { params: Promise<{ collection: string }> }) {
  const { collection } = await params;
  return servePublicApi(request, [collection]);
}
export const OPTIONS = optionsResponse;
