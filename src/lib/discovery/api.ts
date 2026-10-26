import { createHash } from "node:crypto";
import type { DiscoveryEntity, EntityIndex } from "./entities";
import type { EntityType, LiveSwitch } from "./flags";
import { KEY_PATTERN } from "./urls";

/**
 * Versioned public read API, /api/public/v1/*. Pure request-to-response logic so every rule is unit-tested; the route
 * files are thin wrappers. Read-only, no authentication, no private or user data: it serialises the same canonical
 * entity records that feed the sitemaps, feeds and JSON-LD, so the surfaces cannot disagree.
 */
export const API_PREFIX = "/api/public/v1";
export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

/** Public collection name -> entity type. `roles` is an alias of `careers`. */
export const COLLECTIONS: Record<string, EntityType> = {
  opportunities: "opportunity",
  programmes: "programme",
  providers: "provider",
  careers: "career",
  skills: "skill",
  competencies: "competency",
  courses: "course",
  lessons: "lesson",
  "learning-paths": "path",
  guides: "guide",
  changes: "change",
  newsroom: "newsroom",
  today: "edition",
};
export const COLLECTION_ALIASES: Record<string, string> = { roles: "careers" };
export const collectionNameFor = (type: EntityType) => Object.entries(COLLECTIONS).find(([, t]) => t === type)?.[0];

export interface ApiResult { status: number; body: unknown; headers: Record<string, string> }

const CORS = { "access-control-allow-origin": "*", "access-control-expose-headers": "ETag, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset" };
export const CACHE_PUBLIC = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

const problem = (status: number, title: string, detail: string, extra: Record<string, string> = {}): ApiResult => ({
  status,
  body: { type: "about:blank", title, status, detail },
  headers: { ...CORS, "content-type": "application/problem+json; charset=utf-8", "cache-control": "no-store", ...extra },
});

export function serializeEntity(e: DiscoveryEntity, siteUrl: string) {
  const collection = collectionNameFor(e.type);
  return {
    id: e.id,
    type: e.type,
    url: e.canonicalUrl,
    has_own_page: e.hasOwnPage,
    indexable: e.hasOwnPage && e.indexable,
    api_url: collection ? `${siteUrl}${API_PREFIX}/${collection}/${encodeURIComponent(e.key)}` : null,
    title: e.title,
    summary: e.summary,
    updated_at: e.updatedAt,
    updated_basis: e.updatedBasis,
    provenance: {
      basis: e.provenance.basis,
      statement: e.provenance.statement,
      sources: e.provenance.sources.map((s) => ({ url: s.url, role: s.role, label: s.label ?? null, checked_at: s.checkedAt ?? null })),
      verification: e.provenance.verification?.map((v) => ({ field: v.field, status: v.status, checked_at: v.checkedAt ?? null, method: v.method ?? null })) ?? null,
    },
    relationships: e.relationships.map((r) => ({
      rel: r.rel,
      target: { id: r.target.id, type: r.target.type, title: r.target.title, url: r.target.url, api_url: `${siteUrl}${API_PREFIX}/${collectionNameFor(r.target.type)}/${encodeURIComponent(r.target.key)}` },
      ...(r.attributes ? { attributes: r.attributes } : {}),
    })),
    attributes: e.attributes,
  };
}

export function parseListQuery(params: URLSearchParams): { ok: true; page: number; pageSize: number; updatedSince: string | null } | { ok: false; detail: string } {
  const int = (name: string, fallback: number, min: number, max: number) => {
    const raw = params.get(name);
    if (raw === null) return fallback;
    if (!/^\d{1,9}$/.test(raw)) return null;
    const n = Number(raw);
    return n >= min && n <= max ? n : null;
  };
  const page = int("page", 1, 1, 1_000_000);
  if (page === null) return { ok: false, detail: "page must be a positive integer" };
  const pageSize = int("page_size", DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  if (pageSize === null) return { ok: false, detail: `page_size must be an integer from 1 to ${MAX_PAGE_SIZE}` };
  const since = params.get("updated_since");
  if (since !== null && !(/^\d{4}-\d{2}-\d{2}$/.test(since) && Number.isFinite(Date.parse(since)))) return { ok: false, detail: "updated_since must be a date like 2026-10-01" };
  return { ok: true, page, pageSize, updatedSince: since };
}

const withEtag = (request: { headers: { get(name: string): string | null } }, result: ApiResult): ApiResult => {
  const payload = JSON.stringify(result.body);
  const etag = `W/"${createHash("sha1").update(payload).digest("base64url").slice(0, 27)}"`;
  const headers = { ...result.headers, etag };
  if (request.headers.get("if-none-match") === etag) return { status: 304, body: null, headers };
  return { ...result, headers };
};

export function handleApiRequest(
  request: { url: string; headers: { get(name: string): string | null } },
  segments: string[],
  index: EntityIndex,
  isLive: LiveSwitch,
): ApiResult {
  const url = new URL(request.url);
  const siteUrl = index.siteUrl;
  const ok = (body: unknown): ApiResult => withEtag(request, { status: 200, body, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": CACHE_PUBLIC } });

  if (segments.length === 0) {
    const collections = Object.entries(COLLECTIONS).filter(([, type]) => isLive({ type })).map(([name, type]) => ({ name, type, count: index.byType(type).length, url: `${siteUrl}${API_PREFIX}/${name}` }));
    return ok({ name: "Providia public read API", version: "v1", openapi: `${siteUrl}${API_PREFIX}/openapi.json`, collections });
  }
  const name = COLLECTION_ALIASES[segments[0]] ?? segments[0];
  const type = COLLECTIONS[name];
  if (!type || segments.length > 2) return problem(404, "Not found", "Unknown collection.");
  if (!isLive({ type })) return problem(404, "Collection not available", `The ${name} collection is not published yet.`);

  if (segments.length === 2) {
    const key = decodeURIComponentSafe(segments[1]);
    if (!key || !KEY_PATTERN.test(key)) return problem(400, "Bad request", "The identifier is not valid.");
    const entity = index.byId.get(`${type}:${key}`);
    return entity ? ok({ data: serializeEntity(entity, siteUrl) }) : problem(404, "Not found", `No ${type} with that identifier.`);
  }

  const query = parseListQuery(url.searchParams);
  if (!query.ok) return problem(400, "Bad request", query.detail);
  let entities = index.byType(type);
  if (query.updatedSince) entities = entities.filter((e) => e.updatedAt !== null && e.updatedAt.slice(0, 10) >= query.updatedSince!);
  entities = [...entities].sort((a, b) => a.id.localeCompare(b.id));
  const totalItems = entities.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize));
  const start = (query.page - 1) * query.pageSize;
  const link = (page: number) => {
    const p = new URLSearchParams();
    p.set("page", String(page));
    if (query.pageSize !== DEFAULT_PAGE_SIZE) p.set("page_size", String(query.pageSize));
    if (query.updatedSince) p.set("updated_since", query.updatedSince);
    return `${siteUrl}${API_PREFIX}/${name}?${p}`;
  };
  return ok({
    data: entities.slice(start, start + query.pageSize).map((e) => serializeEntity(e, siteUrl)),
    meta: { page: query.page, page_size: query.pageSize, total_items: totalItems, total_pages: totalPages },
    links: { self: link(query.page), first: link(1), last: link(totalPages), next: query.page < totalPages ? link(query.page + 1) : null, prev: query.page > 1 ? link(Math.min(query.page - 1, totalPages)) : null },
  });
}

function decodeURIComponentSafe(value: string): string | null {
  try { return decodeURIComponent(value); } catch { return null; }
}

// ---- rate limiting: fixed window per client, in memory. Best-effort per server instance (serverless instances do not share it);
// the CDN and Vercel firewall are the hard limit. It exists so one client cannot monopolise an instance.
export interface RateLimitState { count: number; resetAt: number }
export const RATE_LIMIT = { limit: 120, windowMs: 60_000, maxClients: 5_000 };
const buckets = new Map<string, RateLimitState>();

export function checkRateLimit(client: string, now = Date.now(), config = RATE_LIMIT, store: Map<string, RateLimitState> = buckets) {
  const current = store.get(client);
  if (!current || current.resetAt <= now) {
    if (store.size >= config.maxClients) for (const [k, v] of store) { if (v.resetAt <= now) store.delete(k); if (store.size < config.maxClients) break; }
    if (store.size >= config.maxClients) store.delete(store.keys().next().value as string);
    store.set(client, { count: 1, resetAt: now + config.windowMs });
    return { allowed: true, remaining: config.limit - 1, resetAt: now + config.windowMs, limit: config.limit };
  }
  current.count += 1;
  return { allowed: current.count <= config.limit, remaining: Math.max(0, config.limit - current.count), resetAt: current.resetAt, limit: config.limit };
}

export function clientKey(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0] ?? "";
  const ip = forwarded.trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : "unknown";
}

export function rateLimitHeaders(r: { limit: number; remaining: number; resetAt: number }, now = Date.now()): Record<string, string> {
  return { "x-ratelimit-limit": String(r.limit), "x-ratelimit-remaining": String(r.remaining), "x-ratelimit-reset": String(Math.ceil(r.resetAt / 1000)), ...(r.remaining === 0 ? { "retry-after": String(Math.max(1, Math.ceil((r.resetAt - now) / 1000))) } : {}) };
}

export const tooManyRequests = (r: { limit: number; remaining: number; resetAt: number }, now = Date.now()): ApiResult => ({
  ...problem(429, "Too many requests", "Rate limit exceeded. Slow down and retry after the indicated time."),
  headers: { ...problem(429, "", "").headers, ...rateLimitHeaders(r, now) },
});

export const API_CORS_HEADERS = CORS;
