import { validIndexNowKey } from "@/lib/discovery/indexnow";

export const dynamic = "force-dynamic";

/**
 * IndexNow key file. The protocol wants it at the site root (/<key>.txt); next.config.ts rewrites
 * /:key.txt to this route (see docs/integration/discovery.md). Serves the key only when it equals INDEXNOW_KEY.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const configured = process.env.INDEXNOW_KEY;
  if (!validIndexNowKey(configured) || key !== configured) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(configured, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
