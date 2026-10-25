/**
 * Fixed-window rate limiter for embeds (M24), in memory, per server instance. Serverless instances do not share memory, so this is a
 * best-effort brake; the CDN cache (widgets are cacheable) and the Vercel firewall are the hard limit, and each partner key also has a
 * database daily cap. Two buckets per request: the client network and, when a key is present, the key itself.
 */
export interface Bucket { count: number; resetAt: number }
export interface LimitResult { allowed: boolean; limit: number; remaining: number; resetAt: number }

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  constructor(private readonly maxEntries = 10_000) {}

  hit(id: string, limit: number, windowMs = 60_000, now = Date.now()): LimitResult {
    const cur = this.buckets.get(id);
    if (!cur || cur.resetAt <= now) {
      if (this.buckets.size >= this.maxEntries) this.evict(now);
      this.buckets.set(id, { count: 1, resetAt: now + windowMs });
      return { allowed: true, limit, remaining: limit - 1, resetAt: now + windowMs };
    }
    cur.count += 1;
    return { allowed: cur.count <= limit, limit, remaining: Math.max(0, limit - cur.count), resetAt: cur.resetAt };
  }

  private evict(now: number) {
    for (const [k, v] of this.buckets) {
      if (v.resetAt <= now) this.buckets.delete(k);
      if (this.buckets.size < this.maxEntries * 0.9) return;
    }
    // everything is live: drop the oldest entries rather than grow without bound
    for (const k of this.buckets.keys()) {
      this.buckets.delete(k);
      if (this.buckets.size < this.maxEntries * 0.9) return;
    }
  }
  get size() { return this.buckets.size; }
}

/** The network a request came from, as the platform reports it. Only used as a rate-limit bucket id, never stored. */
export function clientId(headers: { get(name: string): string | null }): string {
  const raw = (headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0] ?? "").trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(raw) ? raw : "unknown";
}

export const ANON_LIMIT_PER_MIN = 60;
export const KEYED_DEFAULT_PER_MIN = 60;

export function limitHeaders(r: LimitResult, now = Date.now()): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(r.limit),
    "X-RateLimit-Remaining": String(r.remaining),
    "X-RateLimit-Reset": String(Math.ceil(r.resetAt / 1000)),
    ...(r.allowed ? {} : { "Retry-After": String(Math.max(1, Math.ceil((r.resetAt - now) / 1000))) }),
  };
}
