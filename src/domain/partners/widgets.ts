/**
 * Embeddable widgets (M24): the pure security and protocol rules. No I/O.
 *
 * URL scheme (versioned): /embed/v1/<widget>?key=<public partner key>&...  Widgets are server-rendered HTML documents meant for an iframe.
 * The partner key (pk_ + 12 lowercase letters or digits) is PUBLIC. It is used only to attribute loads and to apply that partner's own limits and
 * optional allow-list of framing origins. It grants no read beyond what an anonymous visitor gets and no write of any kind.
 */
export const WIDGET_VERSION = "v1";
export const WIDGETS = ["opportunities", "funding", "readiness", "roadmap"] as const;
export type Widget = (typeof WIDGETS)[number];
export const isWidget = (v: string): v is Widget => (WIDGETS as readonly string[]).includes(v);

export const PARTNER_KEY = /^pk_[a-z0-9]{12}$/;
export const parsePartnerKey = (raw: string | null | undefined): string | null => (raw && PARTNER_KEY.test(raw) ? raw : null);

/** https origin only: scheme://host[:port], lowercase, no path, no wildcard, no query. Mirrors widget_origins_ok() in migration 0079. */
const ORIGIN = /^https:\/\/([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(:[0-9]{1,5})?$/;
export const isValidOrigin = (o: string): boolean => ORIGIN.test(o);

/** Normalise an origin string (as sent in a postMessage event or an allow-list) or return null. */
export function parseOrigin(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 300) return null;
  return ORIGIN.test(raw) ? raw : null;
}

/**
 * frame-ancestors for a widget response. With an allow-list: exactly those origins (and nothing else). Without one: any https page
 * (never http, never file:, never data:). The list can only contain validated origins, so a CSP directive cannot be smuggled in.
 */
export function frameAncestors(allowed: readonly string[] | null | undefined): string {
  const safe = (allowed ?? []).filter(isValidOrigin);
  return safe.length ? `frame-ancestors ${safe.join(" ")}` : "frame-ancestors https:";
}

export interface CspOptions {
  allowedOrigins?: readonly string[] | null;
  /** base64 sha256 of the one inline script (the resize handshake), when the page includes it. */
  scriptHash?: string | null;
}
/**
 * The CSP of a widget document: nothing may load or run except inline CSS and, optionally, the one hashed resize script. No images,
 * fonts, frames, forms, connections or base-URI changes. Frame ancestors are decided separately and deliberately.
 */
export function widgetCsp(o: CspOptions = {}): string {
  const script = o.scriptHash && /^[A-Za-z0-9+/]{43}=$/.test(o.scriptHash) ? `script-src 'sha256-${o.scriptHash}'` : "script-src 'none'";
  return ["default-src 'none'", "style-src 'unsafe-inline'", script, "base-uri 'none'", "form-action 'none'", "connect-src 'none'", "object-src 'none'", frameAncestors(o.allowedOrigins)].join("; ");
}

/** Headers for a widget document. No cookies are ever set. Only the one resource may be framed, and only under frame-ancestors above. */
export function widgetHeaders(o: CspOptions & { cacheSeconds?: number }): Record<string, string> {
  const s = o.cacheSeconds ?? 300;
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": widgetCsp(o),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "X-Robots-Tag": "noindex",
    "Cache-Control": `public, max-age=${s}, s-maxage=${s * 4}, stale-while-revalidate=86400`,
  };
}

// ───────────────────────── output encoding ─────────────────────────

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;", "`": "&#96;" };
/** Escape text for HTML text and double- or single-quoted attribute contexts. Provider-supplied text always goes through this. */
export const escapeHtml = (s: unknown): string => String(s ?? "").replace(/[&<>"'`]/g, (c) => ESC[c]!);
/** Collapse whitespace and drop control characters before display. */
const UNSAFE = new RegExp("[\\x00-\\x1f\\x7f" + String.fromCharCode(0x2028, 0x2029) + String.fromCharCode(0x202a) + "-" + String.fromCharCode(0x202e) + String.fromCharCode(0x2066) + "-" + String.fromCharCode(0x2069) + "]", "g");
export const cleanText = (s: unknown, max = 200): string => String(s ?? "").replace(UNSAFE, " ").replace(/\s+/g, " ").trim().slice(0, max);
/** Text safe to place in HTML: cleaned, truncated, escaped. */
export const safeText = (s: unknown, max = 200): string => escapeHtml(cleanText(s, max));

/** Only same-site relative paths built from slugs are ever linked. Provider-supplied URLs are never rendered as links. */
export const SLUG_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
export const slugOk = (s: unknown): s is string => typeof s === "string" && SLUG_SEGMENT.test(s);

// ───────────────────────── resize protocol ─────────────────────────
// Parent page (embed.js, optional) and widget document talk with two messages. Origins are validated in BOTH directions:
//   parent -> widget  { type: "providia:hello", v: 1 }                       widget accepts it only from window.parent, and only from an
//                                                                            origin on the key's allow-list (when it has one)
//   widget -> parent  { type: "providia:resize", v: 1, height: <number> }    sent to exactly the origin that said hello; the parent accepts it
//                                                                            only from the Providia origin and only from the iframe it created
export const MSG_HELLO = "providia:hello";
export const MSG_RESIZE = "providia:resize";
export const MIN_HEIGHT = 120;
export const MAX_HEIGHT = 4000;

export const helloMessage = () => ({ type: MSG_HELLO, v: 1 });
export const resizeMessage = (height: number) => ({ type: MSG_RESIZE, v: 1, height: Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(height))) });

/** Parent-side validation of a message event. Returns the clamped height or null. */
export function acceptResize(ev: { origin: string; data: unknown; sourceIsKnownFrame: boolean }, providiaOrigin: string): number | null {
  if (ev.origin !== providiaOrigin || !ev.sourceIsKnownFrame) return null;
  const d = ev.data as { type?: unknown; v?: unknown; height?: unknown } | null;
  if (!d || typeof d !== "object" || d.type !== MSG_RESIZE || d.v !== 1 || typeof d.height !== "number" || !Number.isFinite(d.height)) return null;
  return Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(d.height)));
}

/** Widget-side validation of the hello. Returns the origin to answer, or null. */
export function acceptHello(ev: { origin: string; data: unknown; sourceIsParent: boolean }, allowed: readonly string[]): string | null {
  if (!ev.sourceIsParent) return null;
  const d = ev.data as { type?: unknown; v?: unknown } | null;
  if (!d || typeof d !== "object" || d.type !== MSG_HELLO || d.v !== 1) return null;
  const origin = parseOrigin(ev.origin);
  if (!origin) return null;
  if (allowed.length && !allowed.includes(origin)) return null;
  return origin;
}

// ───────────────────────── query parameters ─────────────────────────
export interface WidgetParams {
  key: string | null;
  limit: number;
  theme: "light" | "dark" | "auto";
  resize: boolean;
  level: "secondary" | "undergraduate" | "postgraduate" | null;
  field: string | null;
  path: string | null;
}
const LEVELS = ["secondary", "undergraduate", "postgraduate"] as const;
const FIELDS = ["engineering", "medicine", "law", "business", "science", "computing", "arts"] as const;

/** Parse and clamp query parameters. Unknown or malformed values become defaults; nothing from the query is ever echoed. */
export function parseWidgetParams(q: URLSearchParams): WidgetParams {
  const lim = Number.parseInt(q.get("limit") ?? "", 10);
  const theme = q.get("theme");
  const level = q.get("level");
  const field = q.get("field");
  const path = q.get("path");
  return {
    key: parsePartnerKey(q.get("key")),
    limit: Number.isFinite(lim) ? Math.min(10, Math.max(1, lim)) : 5,
    theme: theme === "light" || theme === "dark" ? theme : "auto",
    resize: q.get("resize") === "1",
    level: (LEVELS as readonly string[]).includes(level ?? "") ? (level as WidgetParams["level"]) : null,
    field: (FIELDS as readonly string[]).includes(field ?? "") ? field : null,
    path: path && /^[a-z0-9][a-z0-9-]{0,80}$/.test(path) ? path : null,
  };
}
