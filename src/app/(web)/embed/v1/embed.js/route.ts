import { SITE_URL } from "@/lib/config";
import { embedScript } from "@/lib/widgets/snippet";

/**
 * GET /embed/v1/embed.js: the optional, tiny, first-party script that only resizes widget iframes marked data-providia.
 * Static text, cacheable, no cookies, no request of its own. CORS-open so a partner page on any origin may load it.
 */
export const dynamic = "force-static";

export function GET() {
  return new Response(embedScript(new URL(SITE_URL).origin), {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
