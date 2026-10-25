import { handleEmbed } from "@/lib/widgets/handler";
import { embedContext } from "@/lib/widgets/server";

/**
 * GET /embed/v1/<widget>  (opportunities | funding | readiness | roadmap)
 * A server-rendered, iframe-able HTML document of public, source-checked data. Read only; no cookies; no third-party requests.
 * A route handler on purpose: the (web) layout's site chrome must not wrap an embed. See docs/WIDGETS.md and docs/integration/partners.md
 * for the header overrides next.config.ts needs so only /embed/** can be framed.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ widget: string }> }) {
  const { widget } = await params;
  return handleEmbed(request, widget, embedContext);
}
export const HEAD = GET;
