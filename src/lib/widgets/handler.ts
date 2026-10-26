import { isWidget, parseWidgetParams, widgetHeaders, type Widget } from "@/domain/partners/widgets";
import { buildWidgetModel, type WidgetDeps } from "./data";
import type { KeyDirectory } from "./keys";
import { ANON_LIMIT_PER_MIN, clientId, limitHeaders, RateLimiter } from "./ratelimit";
import { renderNotice, renderWidget, resizeScript, scriptHash } from "./render";

/**
 * The single request handler behind /embed/v1/<widget> (M24). Read-only: it reads public data and renders HTML. The only thing it ever
 * writes is the anonymous per-key daily load counter (through the narrow widget RPC). It sets no cookies. Order of checks:
 * widget exists -> key (public; unknown keys serve anonymously, suspended keys are refused) -> rate limit -> daily cap -> render.
 */
export interface EmbedContext {
  deps: () => WidgetDeps;
  siteUrl: string;
  keys: KeyDirectory;
  limiter: RateLimiter;
  now?: () => number;
}

const plain = (status: number, text: string) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export async function handleEmbed(request: Request, widgetName: string, ctx: EmbedContext): Promise<Response> {
  if (!isWidget(widgetName)) return plain(404, "Not found");
  const widget: Widget = widgetName;
  const url = new URL(request.url);
  const params = parseWidgetParams(url.searchParams);
  const now = ctx.now?.() ?? Date.now();
  const head = request.method === "HEAD";
  const respond = (status: number, html: string, h: Record<string, string>) => new Response(head ? null : html, { status, headers: h });

  const config = params.key ? await ctx.keys.lookup(params.key) : null;
  const allowedOrigins = config?.allowedOrigins ?? [];
  const refusal = (status: number, title: string, text: string, extra: Record<string, string> = {}) =>
    respond(status, renderNotice(title, text, ctx.siteUrl), { ...widgetHeaders({ allowedOrigins, cacheSeconds: 0 }), "Cache-Control": "no-store", ...extra });

  if (config?.status === "suspended") return refusal(403, "Widget unavailable", "This widget has been switched off by Providia.");

  const net = clientId(request.headers);
  const ip = ctx.limiter.hit(`ip:${net}`, ANON_LIMIT_PER_MIN, 60_000, now);
  const keyed = config ? ctx.limiter.hit(`key:${config.key}`, config.ratePerMin, 60_000, now) : null;
  const worst = !ip.allowed ? ip : keyed && !keyed.allowed ? keyed : null;
  if (worst) return refusal(429, "Too many requests", "This widget is being requested too often. Please try again in a minute.", limitHeaders(worst, now));

  if (config && !(await ctx.keys.recordLoad(config.key, widget))) return refusal(429, "Daily limit reached", "This partner's daily widget limit has been reached. It resets at midnight UTC.", { "Retry-After": "3600" });

  const model = buildWidgetModel(widget, params, ctx.deps());
  const script = params.resize ? resizeScript(allowedOrigins) : null;
  const html = renderWidget(model, { siteUrl: ctx.siteUrl, key: config?.status === "active" ? config.key : null, theme: params.theme, script });
  // Rate-limit headers are only sent on refusals: a cacheable 200 must not carry a stale "remaining" count.
  return respond(200, html, widgetHeaders({ allowedOrigins, scriptHash: script ? scriptHash(script) : null }));
}
