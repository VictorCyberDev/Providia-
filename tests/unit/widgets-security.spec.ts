import { expect, test } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import type { Opportunity } from "../../src/data/types";
import {
  acceptHello, acceptResize, cleanText, escapeHtml, frameAncestors, helloMessage, isValidOrigin, MAX_HEIGHT, MIN_HEIGHT, parseOrigin, parsePartnerKey, parseWidgetParams, resizeMessage, safeText, slugOk, WIDGETS, widgetCsp, widgetHeaders,
} from "../../src/domain/partners/widgets";
import { handleEmbed, type EmbedContext } from "../../src/lib/widgets/handler";
import type { KeyDirectory, PartnerKeyConfig } from "../../src/lib/widgets/keys";
import { parseKeyConfig } from "../../src/lib/widgets/keys";
import { RateLimiter } from "../../src/lib/widgets/ratelimit";
import { renderWidget, resizeScript, scriptHash } from "../../src/lib/widgets/render";
import { buildWidgetModel } from "../../src/lib/widgets/data";
import { embedScript, iframeSnippet, scriptSnippet, widgetUrl } from "../../src/lib/widgets/snippet";
import { guardRpc, WIDGET_RPC, ALL_PARTNERS_RPC } from "../../src/lib/partners/rpc";
import * as embedRoute from "../../src/app/(web)/embed/v1/[widget]/route";
import * as embedJsRoute from "../../src/app/(web)/embed/v1/embed.js/route";

const SITE = "https://providia.app";
const opp = (over: Partial<Opportunity> = {}): Opportunity =>
  ({ id: "o1", slug: "o1", title: "Good Scholarship", shortTitle: "Good", summary: "s", provider: "PA Foundation", trust: "verified", country: "NG", continent: "africa", levels: ["undergraduate"], fields: ["any"], funding: "full", amountText: "Full tuition", deadline: "2026-06-01", badges: [], eligibility: { countries: "any" }, requirements: [{ doc: "transcript", label: "Transcript", status: "confirmed" }], officialUrl: "https://pa.org/apply", lastVerified: "2026-02-20", scamSignals: [], ...over }) as Opportunity;

const HOSTILE = opp({
  id: "evil", slug: "evil", title: '<img src=x onerror=alert(1)>Win "big" & \'more\'', provider: '"><script>alert(document.cookie)</script>', amountText: "'+alert(1)+' `x` <svg/onload=alert(1)>",
  officialUrl: "javascript:alert(1)", deadline: "2026-06-02",
});

const deps = (opps: Opportunity[] = [opp(), HOSTILE]) => ({ opportunities: opps, today: "2026-03-01", paths: [], courses: [] });
const params = (q = "") => parseWidgetParams(new URLSearchParams(q));

function ctx(over: Omit<Partial<EmbedContext>, "now"> & { keys?: KeyDirectory; now?: number } = {}): { c: EmbedContext; log: string[] } {
  const log: string[] = [];
  const keys: KeyDirectory = over.keys ?? { lookup: async () => null, recordLoad: async () => true };
  const spy: KeyDirectory = { lookup: async (k) => (log.push(`lookup:${k}`), keys.lookup(k)), recordLoad: async (k, w) => (log.push(`load:${k}:${w}`), keys.recordLoad(k, w)) };
  return { c: { deps: over.deps ?? (() => deps()), siteUrl: SITE, keys: spy, limiter: over.limiter ?? new RateLimiter(), now: over.now !== undefined ? () => over.now! : undefined }, log };
}
const get = (path: string, headers: Record<string, string> = {}) => new Request(`${SITE}${path}`, { headers });
const keyCfg = (o: Partial<PartnerKeyConfig> = {}): PartnerKeyConfig => ({ key: "pk_abcdefgh1234", label: "Example", allowedOrigins: [], ratePerMin: 60, dailyCap: 1000, status: "active", ...o });
const directory = (cfg: PartnerKeyConfig | null, load = true): KeyDirectory => ({ lookup: async () => cfg, recordLoad: async () => load });

test.describe("widget output encoding (XSS on provider-supplied text)", () => {
  test("escapeHtml covers every character that can break out of text or a quoted attribute", () => {
    expect(escapeHtml(`<>&"'\``)).toBe("&lt;&gt;&amp;&quot;&#39;&#96;");
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(5)).toBe("5");
    expect(escapeHtml("&lt;")).toBe("&amp;lt;"); // never trusts text that already looks escaped
  });

  test("cleanText removes control characters and bidi overrides, collapses whitespace, truncates", () => {
    const nul = String.fromCharCode(0), us = String.fromCharCode(0x1f), bidi = String.fromCharCode(0x202e), ls = String.fromCharCode(0x2028);
    expect(cleanText(`a${nul}b${us}c${bidi}d${ls}e\n\n  f`)).toBe("a b c d e f");
    expect(cleanText("x".repeat(500), 50)).toHaveLength(50);
    expect(safeText("<b>", 10)).toBe("&lt;b&gt;");
  });

  test("hostile titles, providers and amounts are rendered as text; no element or handler can be created", () => {
    const html = renderWidget(buildWidgetModel("opportunities", params(), deps()), { siteUrl: SITE, key: null, theme: "auto" });
    expect(html).not.toMatch(/<img/i);
    expect(html).not.toMatch(/<svg/i);
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<[^>]+\son\w+\s*=/i); // no event-handler attribute inside any tag
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&quot;&gt;&lt;script&gt;alert(document.cookie)&lt;/script&gt;");
    // parse every tag: attribute values never contain a raw quote or angle bracket from provider text
    for (const tag of html.match(/<[a-z][^>]*>/gi) ?? []) expect(tag, tag).not.toMatch(/alert\(/);
  });

  test("a provider-supplied URL is never rendered: javascript:, data: or external links cannot appear", () => {
    for (const w of WIDGETS) {
      const html = renderWidget(buildWidgetModel(w, params(), deps()), { siteUrl: SITE, key: "pk_abcdefgh1234", theme: "auto" });
      expect(html).not.toMatch(/javascript:/i);
      expect(html).not.toMatch(/data:text/i);
      expect(html).not.toContain("pa.org/apply");
      for (const m of html.matchAll(/href="([^"]*)"/g)) expect(m[1]!.startsWith(SITE) || m[1]!.startsWith("/embed/v1/"), m[1]).toBe(true);
    }
  });

  test("slugs that could escape an attribute never become links", () => {
    expect(slugOk("ok-slug_1.2")).toBe(true);
    for (const bad of ['a"b', "a b", "../x", "a/b", "<x>", "", "a'b", "-lead"]) expect(slugOk(bad), bad).toBe(false);
    const quote = opp({ id: "q", slug: 'a"onmouseover="alert(1)', title: "Quote slug" });
    const m = buildWidgetModel("opportunities", params(), deps([quote, opp()]));
    expect(m.widget === "opportunities" && m.rows.map((r) => r.title)).toEqual(["Good Scholarship"]); // the quoted-slug listing is dropped, not linked
    const html = renderWidget(m, { siteUrl: SITE, key: null, theme: "auto" });
    expect(html).not.toContain("onmouseover");
  });

  test("a hostile site URL or key cannot break the document either", () => {
    const html = renderWidget(buildWidgetModel("opportunities", params(), deps()), { siteUrl: 'https://x.test/"><script>1</script>', key: null, theme: "auto" });
    expect(html).not.toMatch(/<script>1/);
    expect(parsePartnerKey('pk_abc"><script>')).toBeNull();
  });

  test("no third-party resource of any kind: no src, link, import, url() or font", () => {
    for (const w of WIDGETS) {
      const html = renderWidget(buildWidgetModel(w, params(), deps()), { siteUrl: SITE, key: null, theme: "dark" });
      const tags = (html.match(/<[a-z][^>]*>/gi) ?? []).join("\n"); // real tags only: escaped provider text is not a tag
      expect(tags).not.toMatch(/\ssrc=|<link|<iframe|<form|<img|<object|<embed|<base|<svg/i);
      expect(html).not.toMatch(/@import|url\(/i);
      expect(html.length).toBeLessThan(9_000);
    }
  });
});

test.describe("widget headers: CSP, frame-ancestors, cookies", () => {
  test("default policy denies everything but inline CSS, and frames only from https pages", () => {
    const csp = widgetCsp();
    for (const d of ["default-src 'none'", "style-src 'unsafe-inline'", "script-src 'none'", "base-uri 'none'", "form-action 'none'", "connect-src 'none'", "object-src 'none'", "frame-ancestors https:"]) expect(csp, d).toContain(d);
    expect(csp).not.toMatch(/unsafe-eval|\*|http:|data:|blob:/);
  });

  test("an allow-list becomes exactly those origins; invalid entries are dropped and cannot smuggle directives", () => {
    expect(frameAncestors(["https://careers.example.edu", "https://b.example.edu:8443"])).toBe("frame-ancestors https://careers.example.edu https://b.example.edu:8443");
    expect(frameAncestors(["https://x.edu; script-src *", "http://insecure.edu", "https://*.edu", "javascript:alert(1)", "https://ok.edu/path"])).toBe("frame-ancestors https:");
    expect(frameAncestors([])).toBe("frame-ancestors https:");
    expect(widgetCsp({ allowedOrigins: ["https://x.edu; script-src *"] })).not.toContain("script-src *");
    expect(isValidOrigin("https://careers.example.edu")).toBe(true);
    for (const bad of ["http://a.edu", "https://a.edu/", "https://a", "ftp://a.edu", "https://a.edu ", "https://A.EDU", "//a.edu", "https://a.edu?x=1"]) expect(isValidOrigin(bad), bad).toBe(false);
  });

  test("the resize script is allowed by hash only, and only when the page includes it", () => {
    const js = resizeScript(["https://x.edu"]);
    const h = scriptHash(js);
    expect(widgetCsp({ scriptHash: h })).toContain(`script-src 'sha256-${h}'`);
    expect(widgetCsp({ scriptHash: "not-a-hash" })).toContain("script-src 'none'");
    expect(widgetCsp({ scriptHash: null })).toContain("script-src 'none'");
  });

  test("response headers: no cookie, nosniff, no referrer, locked permissions, noindex, cacheable", () => {
    const h = widgetHeaders({});
    expect(Object.keys(h).map((k) => k.toLowerCase())).not.toContain("set-cookie");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("no-referrer");
    expect(h["Permissions-Policy"]).toMatch(/camera=\(\).*microphone=\(\).*geolocation=\(\)/);
    expect(h["X-Robots-Tag"]).toBe("noindex");
    expect(h["Cache-Control"]).toMatch(/s-maxage/);
    expect(h["Content-Type"]).toBe("text/html; charset=utf-8");
    expect("X-Frame-Options" in h).toBe(false); // frame-ancestors decides; the global DENY must not apply to /embed (docs/integration/partners.md)
  });
});

test.describe("widget handler: rate limit, keys, caps, no write path", () => {
  test("a normal request returns a complete, cookie-free, correctly headed document", async () => {
    const { c } = ctx();
    const res = await handleEmbed(get("/embed/v1/opportunities?limit=2"), "opportunities", c);
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors https:");
    const html = await res.text();
    expect(html).toContain("Powered by Providia");
    expect(html).toContain('<html lang="en"');
    expect(html).toContain('name="viewport"');
    expect(html).toContain("Good Scholarship");
  });

  test("unknown widgets are 404, other methods are not exported, and HEAD has no body", async () => {
    const { c } = ctx();
    for (const w of ["admin", "../etc/passwd", "opportunities.json", "OPPORTUNITIES", ""]) expect((await handleEmbed(get("/embed/v1/x"), w, c)).status, w).toBe(404);
    expect((await handleEmbed(new Request(`${SITE}/embed/v1/funding`, { method: "HEAD" }), "funding", c)).status).toBe(200);
    expect(await (await handleEmbed(new Request(`${SITE}/embed/v1/funding`, { method: "HEAD" }), "funding", c)).text()).toBe("");
    expect(Object.keys(embedRoute).sort()).toEqual(["GET", "HEAD", "dynamic"]);
    expect(Object.keys(embedJsRoute).sort()).toEqual(["GET", "dynamic"]);
  });

  test("rate limit per network: the 61st request in a minute is a 429 with Retry-After and no data", async () => {
    const { c } = ctx({ now: 1_000_000 });
    const h = { "x-real-ip": "102.90.82.230" };
    for (let i = 0; i < 60; i++) expect((await handleEmbed(get("/embed/v1/funding", h), "funding", c)).status).toBe(200);
    const res = await handleEmbed(get("/embed/v1/funding", h), "funding", c);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).not.toContain("Good Scholarship");
    // another network is unaffected
    expect((await handleEmbed(get("/embed/v1/funding", { "x-real-ip": "102.90.82.231" }), "funding", c)).status).toBe(200);
  });

  test("a key has its own limit, and a 429 page still carries the CSP and no cookie", async () => {
    const { c } = ctx({ keys: directory(keyCfg({ ratePerMin: 2 })), now: 5_000_000 });
    const q = "?key=pk_abcdefgh1234";
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await handleEmbed(get(`/embed/v1/roadmap${q}`, { "x-real-ip": `10.0.0.${i}` }), "roadmap", c)).status);
    expect(statuses).toEqual([200, 200, 429, 429]);
    const res = await handleEmbed(get(`/embed/v1/roadmap${q}`, { "x-real-ip": "10.0.0.9" }), "roadmap", c);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  test("a daily cap stops serving data; a suspended key is refused; an unknown key serves anonymously without echoing the key", async () => {
    const capped = ctx({ keys: directory(keyCfg(), false) });
    const r1 = await handleEmbed(get("/embed/v1/opportunities?key=pk_abcdefgh1234"), "opportunities", capped.c);
    expect(r1.status).toBe(429);
    expect(await r1.text()).not.toContain("Good Scholarship");
    const suspended = ctx({ keys: directory(keyCfg({ status: "suspended" })) });
    const r2 = await handleEmbed(get("/embed/v1/opportunities?key=pk_abcdefgh1234"), "opportunities", suspended.c);
    expect(r2.status).toBe(403);
    expect(suspended.log.some((l) => l.startsWith("load:"))).toBe(false);
    const unknown = ctx({ keys: directory(null) });
    const r3 = await handleEmbed(get("/embed/v1/opportunities?key=pk_zzzzzzzzzzzz"), "opportunities", unknown.c);
    expect(r3.status).toBe(200);
    const html = await r3.text();
    expect(html).not.toContain("pk_zzzzzzzzzzzz"); // an unrecognised key is not reflected into links
    expect(unknown.log.some((l) => l.startsWith("load:"))).toBe(false);
  });

  test("a recognised key is attribution only: it appears as a campaign tag in outbound links and changes no data", async () => {
    const anon = await (await handleEmbed(get("/embed/v1/opportunities?limit=5"), "opportunities", ctx().c)).text();
    const keyed = await (await handleEmbed(get("/embed/v1/opportunities?limit=5&key=pk_abcdefgh1234"), "opportunities", ctx({ keys: directory(keyCfg()) }).c)).text();
    expect(keyed).toContain("utm_content=pk_abcdefgh1234");
    expect(keyed.replaceAll("&amp;utm_content=pk_abcdefgh1234", "")).toBe(anon); // identical content, identical order
  });

  test("the key's allow-list becomes the frame-ancestors of the response", async () => {
    const { c } = ctx({ keys: directory(keyCfg({ allowedOrigins: ["https://careers.example.edu"] })) });
    const res = await handleEmbed(get("/embed/v1/opportunities?key=pk_abcdefgh1234"), "opportunities", c);
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors https://careers.example.edu");
    expect(res.headers.get("content-security-policy")).not.toContain("frame-ancestors https:;");
  });

  test("NO WRITE PATH: the handler only ever looks up a key and increments the anonymous counter", async () => {
    const { c, log } = ctx({ keys: directory(keyCfg()) });
    await handleEmbed(get("/embed/v1/opportunities?key=pk_abcdefgh1234&limit=3&level=undergraduate"), "opportunities", c);
    await handleEmbed(get("/embed/v1/funding?key=pk_abcdefgh1234"), "funding", c);
    expect(log.every((l) => /^(lookup|load):/.test(l))).toBe(true);
    // the database door given to embed code can call exactly two functions
    expect([...WIDGET_RPC]).toEqual(["widget_key_lookup", "widget_record_load"]);
    const door = guardRpc(async () => ({ data: null, error: null }), WIDGET_RPC);
    for (const fn of ALL_PARTNERS_RPC.filter((f) => !(WIDGET_RPC as readonly string[]).includes(f))) expect(() => door(fn, {}), fn).toThrow(/not allowed/);
    expect(() => door("anything_else", {})).toThrow(/not allowed/);
  });

  test("the embed code imports no write-capable module (static check)", () => {
    for (const f of ["data", "render", "handler", "keys", "snippet", "ratelimit"]) {
      const src = readFileSync(`src/lib/widgets/${f}.ts`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
      expect(src, f).not.toMatch(/adminDb|collector\/db|paystack|payments|\.insert\(|\.upsert\(|\.from\(|supabase\/server|referral|ambassador|partners_(approve|mark|draft)/);
    }
    const keys = readFileSync("src/lib/widgets/keys.ts", "utf8");
    expect(keys).toMatch(/widgetRpc/);
    expect(keys).not.toMatch(/partnersRpc|serviceRpc/);
  });

  test("keys from the database are validated, not trusted", () => {
    expect(parseKeyConfig(null)).toBeNull();
    expect(parseKeyConfig({ key: "nope" })).toBeNull();
    expect(parseKeyConfig({ key: "pk_abcdefgh1234", allowedOrigins: ["https://ok.edu", "http://bad.edu", 5, "https://x.edu; script-src *"], ratePerMin: 99999, dailyCap: -4, status: "weird" })).toMatchObject({ allowedOrigins: ["https://ok.edu"], ratePerMin: 60, dailyCap: 50_000, status: "active" });
  });

  test("query parameters are clamped and never echoed", async () => {
    const p = params("limit=9999&theme=<script>&level=phd&field=%22x&path=../../etc&resize=yes&key=bad");
    expect(p).toEqual({ key: null, limit: 10, theme: "auto", resize: false, level: null, field: null, path: null });
    expect(params("limit=0").limit).toBe(1);
    expect(params("limit=abc").limit).toBe(5);
    const html = await (await handleEmbed(get('/embed/v1/opportunities?level=<img src=x>&field="><script>&theme=<svg>'), "opportunities", ctx().c)).text();
    expect(html).not.toMatch(/<img src=x>|<svg>|"><script>/);
  });
});

test.describe("resize protocol: origins are validated in both directions", () => {
  test("parent side accepts only the Providia origin, a known frame, and the exact shape; the height is clamped", () => {
    const ok = { origin: SITE, data: { type: "providia:resize", v: 1, height: 480.2 }, sourceIsKnownFrame: true };
    expect(acceptResize(ok, SITE)).toBe(481);
    expect(acceptResize({ ...ok, origin: "https://evil.example" }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, origin: SITE + ".evil.example" }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, sourceIsKnownFrame: false }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, data: { type: "providia:resize", v: 2, height: 1 } }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, data: { type: "other", v: 1, height: 100 } }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, data: { type: "providia:resize", v: 1, height: "999" } }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, data: { type: "providia:resize", v: 1, height: Number.NaN } }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, data: { type: "providia:resize", v: 1, height: Infinity } }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, data: null }, SITE)).toBeNull();
    expect(acceptResize({ ...ok, data: { type: "providia:resize", v: 1, height: 1e9 } }, SITE)).toBe(MAX_HEIGHT);
    expect(acceptResize({ ...ok, data: { type: "providia:resize", v: 1, height: -5 } }, SITE)).toBe(MIN_HEIGHT);
    expect(resizeMessage(10)).toEqual({ type: "providia:resize", v: 1, height: MIN_HEIGHT });
    expect(helloMessage()).toEqual({ type: "providia:hello", v: 1 });
  });

  test("widget side answers only its parent window, only an https origin, and only an allow-listed one when there is a list", () => {
    const hello = { type: "providia:hello", v: 1 };
    expect(acceptHello({ origin: "https://careers.example.edu", data: hello, sourceIsParent: true }, [])).toBe("https://careers.example.edu");
    expect(acceptHello({ origin: "https://careers.example.edu", data: hello, sourceIsParent: true }, ["https://careers.example.edu"])).toBe("https://careers.example.edu");
    expect(acceptHello({ origin: "https://other.example.edu", data: hello, sourceIsParent: true }, ["https://careers.example.edu"])).toBeNull();
    expect(acceptHello({ origin: "https://careers.example.edu", data: hello, sourceIsParent: false }, [])).toBeNull();
    expect(acceptHello({ origin: "http://careers.example.edu", data: hello, sourceIsParent: true }, [])).toBeNull();
    expect(acceptHello({ origin: "null", data: hello, sourceIsParent: true }, [])).toBeNull();
    expect(acceptHello({ origin: "https://careers.example.edu", data: { type: "providia:hello", v: 2 }, sourceIsParent: true }, [])).toBeNull();
    expect(parseOrigin("https://a.edu")).toBe("https://a.edu");
    expect(parseOrigin("javascript:alert(1)")).toBeNull();
    expect(parseOrigin({})).toBeNull();
  });

  /** Run the REAL inline script in a sandbox with a fake window, to prove the shipped code (not just the domain helper) validates origins. */
  function runWidgetScript(allowed: string[]) {
    const sent: Array<{ msg: unknown; target: string }> = [];
    const parent = { postMessage: (msg: unknown, target: string) => sent.push({ msg, target }) };
    let listener: ((e: unknown) => void) | null = null;
    const sandbox = { parent, addEventListener: (_t: string, fn: (e: unknown) => void) => (listener = fn), document: { documentElement: { getBoundingClientRect: () => ({ height: 433.4 }) } }, Math, JSON };
    vm.runInNewContext(resizeScript(allowed), sandbox);
    return { send: (e: Record<string, unknown>) => listener!(e), sent, parent };
  }
  test("the shipped widget script answers a hello from the parent at exactly the parent's origin", () => {
    const w = runWidgetScript([]);
    w.send({ source: w.parent, origin: "https://careers.example.edu", data: { type: "providia:hello", v: 1 } });
    expect(w.sent).toEqual([{ msg: { type: "providia:resize", v: 1, height: 434 }, target: "https://careers.example.edu" }]);
  });
  test("the shipped widget script ignores strangers: wrong source, wrong shape, non-https origin, off-list origin", () => {
    const w = runWidgetScript(["https://careers.example.edu"]);
    const hello = { type: "providia:hello", v: 1 };
    w.send({ source: {}, origin: "https://careers.example.edu", data: hello }); // not the parent window
    w.send({ source: w.parent, origin: "https://careers.example.edu", data: { type: "providia:hello", v: 2 } });
    w.send({ source: w.parent, origin: "https://careers.example.edu", data: null });
    w.send({ source: w.parent, origin: "https://evil.example", data: hello }); // not on the allow-list
    expect(w.sent).toEqual([]);
    const open = runWidgetScript([]);
    open.send({ source: open.parent, origin: "http://insecure.example", data: hello });
    open.send({ source: open.parent, origin: "null", data: hello });
    open.send({ source: open.parent, origin: "https://x.example/evil", data: hello });
    expect(open.sent).toEqual([]);
  });

  test("the page's CSP hash matches the inline script byte for byte, and the script is present only with resize=1", async () => {
    const { c } = ctx({ keys: directory(keyCfg({ allowedOrigins: ["https://careers.example.edu"] })) });
    const res = await handleEmbed(get("/embed/v1/opportunities?key=pk_abcdefgh1234&resize=1"), "opportunities", c);
    const html = await res.text();
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    const hash = createHash("sha256").update(script, "utf8").digest("base64");
    expect(res.headers.get("content-security-policy")).toContain(`script-src 'sha256-${hash}'`);
    expect(script).toContain('["https://careers.example.edu"]');
    const plain = await (await handleEmbed(get("/embed/v1/opportunities"), "opportunities", ctx().c)).text();
    expect(plain).not.toContain("<script");
  });

  /** Run the REAL embed.js against a fake page with two iframes. */
  function runEmbedJs() {
    const listeners: Record<string, (e: unknown) => void> = {};
    const posted: Array<{ to: string; msg: unknown; frame: string }> = [];
    const mk = (name: string, src: string) => {
      const attrs: Record<string, string> = {};
      return { name, src, __pv: undefined as unknown, style: {} as Record<string, string>, attrs, contentWindow: { postMessage: (msg: unknown, to: string) => posted.push({ to, msg, frame: name }) }, addEventListener: () => {}, setAttribute: (k: string, v: string) => (attrs[k] = v) };
    };
    const a = mk("a", `${SITE}/embed/v1/opportunities?resize=1`), b = mk("b", "https://evil.example/embed/v1/opportunities");
    const sandbox = {
      document: { readyState: "complete", querySelectorAll: () => [a, b], addEventListener: () => {} },
      window: { addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] = fn) },
      URL, Math, Array, isFinite, String,
    };
    vm.runInNewContext(embedScript(SITE), sandbox);
    return { a, b, posted, message: (e: unknown) => listeners.message!(e) };
  }
  test("the shipped embed.js greets only Providia iframes and resizes only the frame that sent a valid message from the Providia origin", () => {
    const p = runEmbedJs();
    expect(p.posted).toEqual([{ to: SITE, msg: { type: "providia:hello", v: 1 }, frame: "a" }]); // the evil.example iframe is never greeted
    const good = { type: "providia:resize", v: 1, height: 612.2 };
    p.message({ origin: "https://evil.example", source: p.a.contentWindow, data: good });
    p.message({ origin: SITE, source: {}, data: good }); // not one of our frames
    p.message({ origin: SITE, source: p.b.contentWindow, data: good }); // the foreign iframe was filtered out
    p.message({ origin: SITE, source: p.a.contentWindow, data: { type: "providia:resize", v: 1, height: "612" } });
    p.message({ origin: SITE, source: p.a.contentWindow, data: { type: "providia:resize", v: 9, height: 612 } });
    expect(p.a.style.height).toBeUndefined();
    p.message({ origin: SITE, source: p.a.contentWindow, data: good });
    expect(p.a.style.height).toBe("613px");
    expect(p.a.attrs.height).toBe("613");
    p.message({ origin: SITE, source: p.a.contentWindow, data: { type: "providia:resize", v: 1, height: 9e9 } });
    expect(p.a.style.height).toBe(`${MAX_HEIGHT}px`);
    expect(p.b.style.height).toBeUndefined();
  });

  test("embed.js does one thing: no network, storage, cookie, eval, DOM injection or navigation; and it is tiny", () => {
    const js = embedScript(SITE);
    for (const banned of ["fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "document.cookie", "localStorage", "sessionStorage", "indexedDB", "eval(", "Function(", "innerHTML", "outerHTML", "document.write", "createElement", "appendChild", "location", "importScripts", "navigator"]) expect(js, banned).not.toContain(banned);
    expect(js.length).toBeLessThan(2_000);
    expect(js).toContain(JSON.stringify(SITE));
    const w = resizeScript(["https://x.edu"]);
    for (const banned of ["fetch(", "XMLHttpRequest", "document.cookie", "localStorage", "eval(", "innerHTML", "location"]) expect(w, banned).not.toContain(banned);
    expect(w.length).toBeLessThan(900);
  });
});

test.describe("rate limiter", () => {
  test("fixed window, bounded memory, independent buckets", () => {
    const l = new RateLimiter(50);
    expect(l.hit("a", 2, 1000, 0).allowed).toBe(true);
    expect(l.hit("a", 2, 1000, 1).allowed).toBe(true);
    expect(l.hit("a", 2, 1000, 2)).toMatchObject({ allowed: false, remaining: 0 });
    expect(l.hit("b", 2, 1000, 2).allowed).toBe(true);
    expect(l.hit("a", 2, 1000, 1001).allowed).toBe(true); // a new window
    for (let i = 0; i < 500; i++) l.hit(`k${i}`, 1, 1000, 5000);
    expect(l.size).toBeLessThanOrEqual(50);
  });
});

test.describe("snippets", () => {
  test("the iframe snippet needs no script, is escaped, and bounds its height", () => {
    const s = iframeSnippet({ siteUrl: SITE, widget: "opportunities", key: "pk_abcdefgh1234" })!;
    expect(s).toBe('<iframe src="https://providia.app/embed/v1/opportunities?key=pk_abcdefgh1234" title="Verified opportunities from Providia" width="100%" height="520" loading="lazy" referrerpolicy="no-referrer" style="border:0;max-width:100%"></iframe>');
    expect(s).not.toContain("<script");
    expect(iframeSnippet({ siteUrl: SITE, widget: "opportunities", height: 99999 })).toContain('height="4000"');
    expect(iframeSnippet({ siteUrl: SITE, widget: "opportunities", height: 1 })).toContain('height="120"');
    expect(iframeSnippet({ siteUrl: SITE, widget: "../admin" })).toBeNull();
    expect(widgetUrl({ siteUrl: SITE, widget: "funding", key: '"><script>' })).toBe("https://providia.app/embed/v1/funding"); // a malformed key is dropped
    expect(widgetUrl({ siteUrl: SITE, widget: "roadmap", extra: { path: "ai-agents", "bad key": "x", level: "<x>" } })).toBe("https://providia.app/embed/v1/roadmap?path=ai-agents");
  });
  test("the optional resize variant marks the iframe and adds one script tag", () => {
    const s = iframeSnippet({ siteUrl: SITE, widget: "readiness", resize: true })!;
    expect(s).toContain("resize=1");
    expect(s).toContain(" data-providia");
    expect(scriptSnippet(SITE)).toBe('<script async src="https://providia.app/embed/v1/embed.js"></script>');
  });
});
