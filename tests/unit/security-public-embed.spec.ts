import { expect, test } from "@playwright/test";
import * as nextConfigModule from "../../next.config";
const nextConfig = (nextConfigModule as unknown as { default: { headers?: () => Promise<unknown> } }).default;
import { handleEmbed, type EmbedContext } from "../../src/lib/widgets/handler";
import { RateLimiter, clientId, ANON_LIMIT_PER_MIN } from "../../src/lib/widgets/ratelimit";
import type { KeyDirectory, PartnerKeyConfig } from "../../src/lib/widgets/keys";
import { parseKeyConfig } from "../../src/lib/widgets/keys";
import type { Opportunity } from "../../src/data/types";

/**
 * Security review: embed abuse and the header configuration around it. Handler level (the real production smoke against `next start` is recorded in
 * docs/SECURITY_REVIEW_PUBLIC.md). Existing coverage (output encoding, CSP shape, resize protocol) lives in tests/unit/widgets-security.spec.ts.
 */
const SITE = "https://providia.app";
const o: Opportunity = { id: "o1", slug: "o1", title: "Good Scholarship", shortTitle: "Good", summary: "s", provider: "PA Foundation", trust: "verified", country: "NG", continent: "africa", levels: ["undergraduate"], fields: ["any"], funding: "full", amountText: "Full tuition", deadline: "2026-06-01", badges: [], eligibility: { countries: "any" }, requirements: [{ doc: "transcript", label: "Transcript", status: "confirmed" }], officialUrl: "https://pa.org/apply", lastVerified: "2026-02-20", scamSignals: [] } as unknown as Opportunity;
const keyCfg = (over: Partial<PartnerKeyConfig> = {}): PartnerKeyConfig => ({ key: "pk_abcdefgh1234", label: "Example", allowedOrigins: ["https://partner.example"], ratePerMin: 60, dailyCap: 1000, status: "active", ...over });
const dir = (cfg: PartnerKeyConfig | null): KeyDirectory => ({ lookup: async () => cfg, recordLoad: async () => true });
const ctx = (cfg: PartnerKeyConfig | null, limiter = new RateLimiter()): EmbedContext => ({ deps: () => ({ opportunities: [o], today: "2026-03-01", paths: [], courses: [] }), siteUrl: SITE, keys: dir(cfg), limiter, now: () => 1_000_000 });
const get = (path: string, headers: Record<string, string> = {}) => new Request(`${SITE}${path}`, { headers });

test.describe("embeds: the response depends on the URL and nothing else (no cache poisoning without Vary)", () => {
  test("Host, X-Forwarded-Host, Origin, Referer, Cookie, Accept-Language and Authorization never change the body or the headers", async () => {
    const path = "/embed/v1/opportunities?key=pk_abcdefgh1234&theme=dark&resize=1";
    const base = await handleEmbed(get(path), "opportunities", ctx(keyCfg()));
    const baseBody = await base.text();
    const variants: Array<Record<string, string>> = [
      { host: "evil.example" }, { "x-forwarded-host": "evil.example" }, { origin: "https://evil.example" }, { referer: "https://evil.example/page?x=1" },
      { cookie: "pv_country=XX; pv_ref=abc; session=1" }, { "accept-language": "fr-FR,fr;q=0.9" }, { authorization: "Bearer stolen" }, { "x-forwarded-proto": "http" }, { "user-agent": "Mozilla/5.0 (iPhone)" },
    ];
    for (const h of variants) {
      const r = await handleEmbed(get(path, h), "opportunities", ctx(keyCfg()));
      expect(await r.text(), JSON.stringify(h)).toBe(baseBody);
      for (const k of ["content-security-policy", "cache-control", "content-type", "referrer-policy"]) expect(r.headers.get(k), `${k} with ${JSON.stringify(h)}`).toBe(base.headers.get(k));
    }
    expect(baseBody).not.toContain("evil.example");
    expect(baseBody.match(/https?:\/\/[^"'\s<>)]+/g)!.every((u) => u.startsWith(SITE) || u.startsWith("https://partner.example") /* the key's own allow-list, inside the hashed resize script */)).toBe(true);
  });

  test("no cookie is ever set, and a framing exception is expressed only as CSP frame-ancestors (never X-Frame-Options)", async () => {
    for (const w of ["opportunities", "funding", "readiness", "roadmap"] as const) {
      const r = await handleEmbed(get(`/embed/v1/${w}?key=pk_abcdefgh1234`, { cookie: "a=b" }), w, ctx(keyCfg()));
      expect(r.headers.get("set-cookie")).toBeNull();
      expect(r.headers.get("x-frame-options")).toBeNull();
      expect(r.headers.get("content-security-policy")).toContain("frame-ancestors https://partner.example");
      expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
      expect(r.headers.get("access-control-allow-origin")).toBeNull(); // a widget is a document, not a CORS-readable API
    }
  });

  test("a key's origin list cannot smuggle CSP directives or CRLF into a header, even if the database held such a value", () => {
    const parsed = parseKeyConfig({ key: "pk_abcdefgh1234", label: "x", allowedOrigins: ["https://ok.example", "https://a.example; script-src *", "https://b.example\r\nSet-Cookie: x=1", "*", "http://insecure.example", "https://ok.example/path", "https://*.example.com"], ratePerMin: 60, dailyCap: 10, status: "active" });
    expect(parsed!.allowedOrigins).toEqual(["https://ok.example"]);
  });

  test("hostile query parameters (CRLF, CSP smuggling, oversize) never reach the headers or the body", async () => {
    const q = `key=pk_abcdefgh1234%0d%0aX-Evil:1&theme=%22%3E%3Cscript%3E&path=%3Cimg%20src%3Dx%3E&limit=999999999999&level=%00&field=%0d%0a&resize=1%0d%0a&x=${"a".repeat(8000)}`;
    const r = await handleEmbed(get(`/embed/v1/roadmap?${q}`), "roadmap", ctx(null));
    const text = await r.text();
    expect(r.status).toBe(200);
    expect([...r.headers.keys()].some((k) => k.startsWith("x-evil"))).toBe(false);
    expect(text).not.toMatch(/<script/i);
    expect(text).not.toContain("X-Evil");
  });
});

test.describe("embeds: rate limits and key enumeration", () => {
  test("a spoofed X-Forwarded-For does not buy a fresh bucket when the platform's x-real-ip is present", async () => {
    const limiter = new RateLimiter();
    const c = ctx(null, limiter);
    let limited = 0;
    for (let i = 0; i < ANON_LIMIT_PER_MIN + 20; i++) {
      const r = await handleEmbed(get("/embed/v1/funding", { "x-real-ip": "203.0.113.9", "x-forwarded-for": `10.0.${i % 250}.${i % 200}` }), "funding", c);
      if (r.status === 429) limited++;
    }
    expect(limited).toBe(20);
    expect(clientId(new Headers({ "x-real-ip": "203.0.113.9", "x-forwarded-for": "1.2.3.4" }))).toBe("203.0.113.9");
    // junk in the header is not a bucket id: it falls into the shared "unknown" bucket instead of minting unlimited private buckets
    expect(clientId(new Headers({ "x-real-ip": "not an ip; drop table" }))).toBe("unknown");
    expect(clientId(new Headers({ "x-forwarded-for": "a".repeat(500) }))).toBe("unknown");
  });

  test("the limiter's memory is bounded under a flood of distinct clients", () => {
    const l = new RateLimiter(500);
    for (let i = 0; i < 5000; i++) l.hit(`ip:10.0.${Math.floor(i / 250)}.${i % 250}`, 60, 60_000, 1_000_000);
    expect(l.size).toBeLessThanOrEqual(500);
  });

  test("unknown, malformed and suspended keys: unknown and malformed serve anonymously and reveal nothing about keys; only a suspended key is refused", async () => {
    const unknown = await handleEmbed(get("/embed/v1/opportunities?key=pk_zzzzzzzzzzzz"), "opportunities", ctx(null));
    const malformed = await handleEmbed(get("/embed/v1/opportunities?key=pk_short"), "opportunities", ctx(null));
    const none = await handleEmbed(get("/embed/v1/opportunities"), "opportunities", ctx(null));
    expect(unknown.status).toBe(200);
    expect(await unknown.text()).toBe(await none.text());
    expect(await malformed.text()).toBe(await (await handleEmbed(get("/embed/v1/opportunities"), "opportunities", ctx(null))).text());
    const suspended = await handleEmbed(get("/embed/v1/opportunities?key=pk_abcdefgh1234"), "opportunities", ctx(keyCfg({ status: "suspended" })));
    expect(suspended.status).toBe(403);
    expect(suspended.headers.get("cache-control")).toBe("no-store");
    // a key never appears in a malformed form in the page (it is only echoed in the validated attribution parameter)
    const ok = await (await handleEmbed(get("/embed/v1/opportunities?key=pk_abcdefgh1234"), "opportunities", ctx(keyCfg()))).text();
    expect(ok.match(/pk_[^&"'\s<]*/g)!.every((k) => /^pk_[a-z0-9]{12}$/.test(k))).toBe(true);
  });
});

test.describe("security headers: only /embed/** may be framed, everywhere else keeps the full set", () => {
  type Rule = { source: string; headers: Array<{ key: string; value: string }> };
  const rules = async (): Promise<Rule[]> => (await nextConfig.headers!()) as Rule[];
  /** Next compiles `source` with path-to-regexp; the sources used here are plain paths with one parenthesised regex group or a trailing :path*. */
  const matches = (source: string, path: string) => new RegExp(`^${source.replace(/:path\*/g, "(?:.*)")}$`).test(path);
  const headersFor = async (path: string) => {
    const out = new Map<string, string>();
    for (const r of await rules()) if (matches(r.source, path)) for (const h of r.headers) out.set(h.key.toLowerCase(), h.value);
    return out;
  };

  test("pages, APIs, admin and look-alike paths carry X-Frame-Options DENY, nosniff, the referrer policy and the permissions policy", async () => {
    for (const path of ["/", "/app", "/admin", "/admin/control-room", "/api/public/v1/skills", "/api/embed/v1/snippet", "/api/growth/read_state", "/embedded", "/embed", "/embedx/v1/funding", "/partners/widgets", "/join/abcdef1234", "/today", "/newsroom/x", "/providers/pa", "/EMBED/v1/funding", "//embed/v1/funding"]) {
      const h = await headersFor(path);
      expect(h.get("x-frame-options"), path).toBe("DENY");
      expect(h.get("x-content-type-options"), path).toBe("nosniff");
      expect(h.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(h.get("permissions-policy"), path).toContain("geolocation=()");
    }
  });

  test("/embed/** is the only exception: no X-Frame-Options, no camera or microphone grant, nosniff kept; the handler adds its own CSP", async () => {
    for (const path of ["/embed/v1/opportunities", "/embed/v1/funding", "/embed/v1/embed.js", "/embed/v2/anything"]) {
      const h = await headersFor(path);
      expect(h.get("x-frame-options"), path).toBeUndefined();
      expect(h.get("permissions-policy"), path).toBeUndefined(); // the camera=(self) grant of the site is not applied to embeds; the handler sets camera=()
      expect(h.get("x-content-type-options"), path).toBe("nosniff");
    }
  });

  test("the site-wide Permissions-Policy grants camera and microphone to this origin only", async () => {
    const h = await headersFor("/app");
    expect(h.get("permissions-policy")).toContain("camera=(self)");
    expect(h.get("permissions-policy")).toContain("microphone=(self)");
    expect(h.get("permissions-policy")).not.toMatch(/camera=\*|microphone=\*|camera=\(\)\s*,\s*camera=\(self\)/);
  });
});
