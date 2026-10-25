import { SITE_URL } from "@/lib/config";
import { isWidget, WIDGETS } from "@/domain/partners/widgets";
import { iframeSnippet, scriptSnippet, widgetUrl } from "@/lib/widgets/snippet";

/**
 * GET /api/embed/v1/snippet?widget=opportunities&key=pk_xxxxxxxxxxxx&height=520&resize=1
 * Returns the iframe snippet (and, with resize=1, the optional resizer script tag) for a widget. Pure string building: it reads and writes
 * nothing. The key is public and only validated for shape here. Output is HTML-escaped; unknown widgets are refused.
 */
export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" };

export function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const widget = q.get("widget") ?? "";
  if (!isWidget(widget)) return Response.json({ error: "unknown_widget", widgets: WIDGETS }, { status: 404, headers });
  const resize = q.get("resize") === "1";
  const height = Number.parseInt(q.get("height") ?? "", 10);
  const opts = { siteUrl: SITE_URL, widget, key: q.get("key"), resize, height: Number.isFinite(height) ? height : undefined };
  return Response.json({ widget, version: "v1", url: widgetUrl(opts), iframe: iframeSnippet(opts), script: resize ? scriptSnippet(SITE_URL) : null }, { headers });
}
