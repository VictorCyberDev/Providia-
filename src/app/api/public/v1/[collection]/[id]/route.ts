import { optionsResponse, servePublicApi } from "@/lib/discovery/api-route";

export const dynamic = "force-dynamic";

/** GET /api/public/v1/<collection>/<key>, e.g. /api/public/v1/skills/ai.rag-pipelines */
export async function GET(request: Request, { params }: { params: Promise<{ collection: string; id: string }> }) {
  const { collection, id } = await params;
  return servePublicApi(request, [collection, id]);
}
export const OPTIONS = optionsResponse;
