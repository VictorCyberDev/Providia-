import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isBlockedIp, parseIPv4, parseIPv6 } from "./ip-policy";

/**
 * SSRF-safe page fetcher. Used for every server-side fetch of a URL that is not ours: source rechecks and the
 * collector's page fetches.
 *
 * Defences, each covered by tests/unit/source-safe-fetch.spec.ts with injected DNS and transport (no network):
 *  - protocol allowlist (https; http only when a caller explicitly opts in), no credentials in the URL, default port only
 *  - no IP literals in any notation (decimal, hex, octal, bracketed IPv6, IPv4-mapped IPv6), no reserved or internal names
 *  - DNS: EVERY returned address (A and AAAA) must be public; one private answer rejects the host
 *  - DNS rebinding: the connection goes to the address that was validated (the transport is handed the IP and may not
 *    resolve again); the TLS name and Host header stay the original hostname
 *  - every redirect hop is parsed, validated and resolved again from scratch; limits and loop detection
 *  - one overall deadline across all hops and the body read (slow bodies are cut off), body size cap, identity encoding
 *  - content-type allowlist, bounded retries for transient failures only (never for a policy rejection)
 */

export type SafeFetchFailure =
  | "invalid_url"
  | "blocked_protocol"
  | "blocked_credentials"
  | "blocked_port"
  | "blocked_host"
  | "blocked_address"
  | "dns_failure"
  | "too_many_redirects"
  | "redirect_loop"
  | "bad_redirect"
  | "timeout"
  | "body_too_large"
  | "unsupported_content_type"
  | "network_error";

export type RedirectHop = { from: string; to: string; status: number };

export type SafeFetchResult =
  | {
      ok: true;
      finalUrl: string;
      status: number;
      contentType: string;
      body: string;
      bytes: number;
      truncated: boolean;
      redirects: RedirectHop[];
      /** The address the final response was fetched from. */
      address: string;
      attempts: number;
    }
  | { ok: false; reason: SafeFetchFailure; detail: string; status?: number; redirects: RedirectHop[]; attempts: number };

export type ResolvedAddress = { address: string; family: 4 | 6 };
export type Resolver = (hostname: string) => Promise<ResolvedAddress[]>;

export type TransportRequest = {
  url: URL;
  /** The validated address to connect to. The transport must not perform its own DNS lookup. */
  address: string;
  family: 4 | 6;
  headers: Record<string, string>;
  signal: AbortSignal;
};
export type TransportResponse = { status: number; headers: Record<string, string | undefined>; body: AsyncIterable<Uint8Array>; destroy: () => void };
export type Transport = (req: TransportRequest) => Promise<TransportResponse>;

export type SafeFetchOptions = {
  resolver?: Resolver;
  transport?: Transport;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Total time for all hops, retries and the body read. Default 10 s. */
  timeoutMs?: number;
  maxBytes?: number;
  /** Keep the first maxBytes instead of failing when the body is larger. Default false (a partial page must not be fingerprinted as whole). */
  truncate?: boolean;
  maxRedirects?: number;
  /** Retries for network errors and 429/502/503/504 on one hop. Default 1. Policy rejections are never retried. */
  maxRetries?: number;
  allowHttp?: boolean;
  allowedContentTypes?: string[];
  userAgent?: string;
};

export const DEFAULT_USER_AGENT = "Mozilla/5.0 (compatible; ProvidiaBot/1.0; +https://providia.app/editorial)";
export const DEFAULT_CONTENT_TYPES = ["text/html", "application/xhtml+xml", "text/plain", "application/xml", "text/xml"];

const RESERVED_SUFFIX = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/;

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: SafeFetchFailure; detail: string };

/** Validate everything that can be judged from the URL text alone. DNS is judged separately. */
export function validatePublicUrl(raw: string, opts: { allowHttp?: boolean } = {}): UrlCheck {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "invalid_url", detail: "not a valid absolute URL" };
  }
  const httpsOnly = !opts.allowHttp;
  if (u.protocol !== "https:" && !(opts.allowHttp && u.protocol === "http:")) {
    return { ok: false, reason: "blocked_protocol", detail: `protocol ${u.protocol} is not allowed${httpsOnly ? " (https only)" : ""}` };
  }
  if (u.username || u.password) return { ok: false, reason: "blocked_credentials", detail: "credentials in URL" };
  const defaultPort = u.protocol === "https:" ? "443" : "80";
  if (u.port && u.port !== defaultPort) return { ok: false, reason: "blocked_port", detail: `port ${u.port} is not allowed` };
  const host = u.hostname.replace(/\.$/, "").toLowerCase();
  if (!host) return { ok: false, reason: "invalid_url", detail: "empty host" };
  // WHATWG parsing already folds decimal, hex and octal IPv4 into dotted form and brackets IPv6; all literals are refused.
  if (host.startsWith("[") || host.includes(":") || parseIPv4(host) !== null || /^[\d.]+$/.test(host) || parseIPv6(host)) {
    return { ok: false, reason: "blocked_host", detail: "IP literal hosts are not allowed" };
  }
  if (!host.includes(".") || RESERVED_SUFFIX.test(host)) return { ok: false, reason: "blocked_host", detail: "internal or reserved host name" };
  return { ok: true, url: u };
}

const defaultResolver: Resolver = async (hostname) => {
  const all = await dnsLookup(hostname, { all: true, verbatim: true });
  return all.map((a) => ({ address: a.address, family: a.family === 6 ? 6 : 4 }));
};

/** Real transport: connects to the validated IP; TLS verification and SNI use the original hostname. */
export const nodeTransport: Transport = ({ url, address, family, headers, signal }) =>
  new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const mod = isHttps ? https : http;
    const req = mod.request(
      {
        host: address,
        family,
        port: url.port ? Number(url.port) : isHttps ? 443 : 80,
        method: "GET",
        path: `${url.pathname}${url.search}`,
        headers: { ...headers, Host: url.host },
        agent: false,
        signal,
        ...(isHttps ? { servername: url.hostname.replace(/\.$/, "") } : {}),
      },
      (res) => {
        const h: Record<string, string | undefined> = {};
        for (const [k, v] of Object.entries(res.headers)) h[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
        resolve({ status: res.statusCode ?? 0, headers: h, body: res, destroy: () => res.destroy() });
      },
    );
    req.on("error", reject);
    req.end();
  });

class Deadline extends Error {}

function withDeadline<T>(p: Promise<T>, deadlineAt: number, now: () => number): Promise<T> {
  const left = deadlineAt - now();
  if (left <= 0) return Promise.reject(new Deadline("deadline"));
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Deadline("deadline")), left);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);
const TRANSIENT = new Set([429, 502, 503, 504]);

export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const resolver = options.resolver ?? defaultResolver;
  const transport = options.transport ?? nodeTransport;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxBytes = options.maxBytes ?? 1_500_000;
  const maxRedirects = options.maxRedirects ?? 5;
  const maxRetries = options.maxRetries ?? 1;
  const types = (options.allowedContentTypes ?? DEFAULT_CONTENT_TYPES).map((t) => t.toLowerCase());
  const deadlineAt = now() + timeoutMs;
  const redirects: RedirectHop[] = [];
  const visited = new Set<string>();
  let attempts = 0;

  const fail = (reason: SafeFetchFailure, detail: string, status?: number): SafeFetchResult => ({ ok: false, reason, detail, ...(status !== undefined ? { status } : {}), redirects, attempts });

  const controller = new AbortController();
  let current = rawUrl;
  try {
    for (let hop = 0; ; hop++) {
      const check = validatePublicUrl(current, { allowHttp: options.allowHttp });
      if (!check.ok) return fail(check.reason, hop === 0 ? check.detail : `redirect target rejected: ${check.detail}`);
      const url = check.url;
      const visitKey = `${url.protocol}//${url.host}${url.pathname}${url.search}`;
      if (visited.has(visitKey)) return fail("redirect_loop", `redirect loop at ${visitKey}`);
      visited.add(visitKey);

      let addresses: ResolvedAddress[];
      try {
        addresses = await withDeadline(resolver(url.hostname.replace(/\.$/, "")), deadlineAt, now);
      } catch (e) {
        if (e instanceof Deadline) return fail("timeout", "DNS resolution exceeded the deadline");
        return fail("dns_failure", "host did not resolve");
      }
      if (!addresses.length) return fail("dns_failure", "host resolved to no addresses");
      const bad = addresses.find((a) => isBlockedIp(a.address));
      if (bad) return fail("blocked_address", `host resolves to a non-public address (${bad.address})`);
      const target = addresses[0]!;

      let response: TransportResponse | null = null;
      let lastErr = "";
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        attempts++;
        if (now() >= deadlineAt) return fail("timeout", "deadline exceeded");
        try {
          const r = await withDeadline(
            transport({
              url,
              address: target.address,
              family: target.family,
              signal: controller.signal,
              headers: {
                "User-Agent": options.userAgent ?? DEFAULT_USER_AGENT,
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8",
                "Accept-Encoding": "identity",
              },
            }),
            deadlineAt,
            now,
          );
          if (TRANSIENT.has(r.status) && attempt < maxRetries) {
            r.destroy();
            lastErr = `HTTP ${r.status}`;
            const ra = Number(r.headers["retry-after"]);
            await sleep(Math.min(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 250 * 2 ** attempt, 2_000));
            continue;
          }
          response = r;
          break;
        } catch (e) {
          if (e instanceof Deadline) return fail("timeout", "deadline exceeded while connecting");
          lastErr = e instanceof Error ? e.message : "network error";
          if (attempt < maxRetries) await sleep(Math.min(250 * 2 ** attempt, 2_000));
        }
      }
      if (!response) return fail("network_error", lastErr || "no response");

      if (REDIRECT.has(response.status)) {
        response.destroy();
        const loc = response.headers["location"];
        if (!loc) return fail("bad_redirect", `HTTP ${response.status} without Location`, response.status);
        if (hop >= maxRedirects) return fail("too_many_redirects", `more than ${maxRedirects} redirects`, response.status);
        let next: string;
        try {
          next = new URL(loc, url).toString();
        } catch {
          return fail("bad_redirect", "unparseable Location", response.status);
        }
        redirects.push({ from: url.toString(), to: next, status: response.status });
        current = next;
        continue;
      }

      const contentType = (response.headers["content-type"] ?? "").toLowerCase();
      const mime = contentType.split(";")[0]!.trim();
      const status = response.status;
      // Error pages are not read at all: nothing from them is ever used.
      if (status >= 400 || status < 200) {
        response.destroy();
        return { ok: true, finalUrl: url.toString(), status, contentType, body: "", bytes: 0, truncated: false, redirects, address: target.address, attempts };
      }
      if (!types.includes(mime)) {
        response.destroy();
        return fail("unsupported_content_type", `content type "${mime || "missing"}" is not allowed`, status);
      }
      const declared = Number(response.headers["content-length"]);
      if (!options.truncate && Number.isFinite(declared) && declared > maxBytes) {
        response.destroy();
        return fail("body_too_large", `declared length ${declared} exceeds ${maxBytes}`, status);
      }

      const chunks: Uint8Array[] = [];
      let bytes = 0;
      let truncated = false;
      const reader = (async () => {
        for await (const chunk of response.body) {
          const room = maxBytes - bytes;
          if (chunk.byteLength > room) {
            if (!options.truncate) throw new TooLarge();
            if (room > 0) chunks.push(chunk.subarray(0, room));
            bytes += Math.max(room, 0);
            truncated = true;
            return;
          }
          chunks.push(chunk);
          bytes += chunk.byteLength;
        }
      })();
      try {
        await withDeadline(reader, deadlineAt, now);
      } catch (e) {
        response.destroy();
        controller.abort();
        reader.catch(() => undefined);
        if (e instanceof Deadline) return fail("timeout", "body was too slow", status);
        if (e instanceof TooLarge) return fail("body_too_large", `body exceeds ${maxBytes} bytes`, status);
        return fail("network_error", "body read failed", status);
      }
      if (truncated) response.destroy();
      const buf = new Uint8Array(bytes);
      let off = 0;
      for (const c of chunks) {
        buf.set(c, off);
        off += c.byteLength;
      }
      return { ok: true, finalUrl: url.toString(), status, contentType, body: new TextDecoder().decode(buf), bytes, truncated, redirects, address: target.address, attempts };
    }
  } finally {
    // Nothing may outlive the call.
    if (!controller.signal.aborted) controller.abort();
  }
}

class TooLarge extends Error {}
