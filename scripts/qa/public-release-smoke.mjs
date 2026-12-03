#!/usr/bin/env node
import { pathToFileURL } from "node:url";

const live = new Set(["providia.app", "www.providia.app", "providia.vercel.app", "providia-rsqp.onrender.com"]);
const loopback = new Set(["127.0.0.1", "[::1]", "localhost"]);
const policyValid = /<title>[^<]*Privacy Policy/i;
const signupValid = /<title>[^<]*Create your account/i;
const jsonType = /^application\/json(?:;|$)/i;
const indexBlocked = (h) => /\bnoindex\b/i.test(h.get("x-robots-tag") || "");

export function target(mode, address) {
  const url = new URL(address);
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("Use an origin only (no credentials, query, or path).");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback.has(host))) throw new Error("Use HTTPS, or an HTTP loopback fixture.");
  if (mode === "live-baseline" && url.origin !== "https://providia.app") throw new Error("Live baseline is only for the canonical public origin.");
  if (mode === "staging" && live.has(host)) throw new Error("Refusing a known production host as a staging origin.");
  if (!["live-baseline", "staging"].includes(mode)) throw new Error("Choose live-baseline or staging.");
  return url;
}

export async function checkPublicRelease(mode, address, fetcher = fetch) {
  const origin = target(mode, address);
  const paths = ["/api/health", "/signup", "/privacy", "/api/profile/signup-status", "/robots.txt", "/sitemap.xml"];
  const checks = await Promise.all(paths.map(async (path) => {
    try {
      const res = await fetcher(new URL(path, origin), {
        method: "GET", redirect: "manual", credentials: "omit", cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      const { headers, status } = res;
      const type = headers.get("content-type") || "";
      if (status >= 300 && status < 400) return { path, status, verdict: "fail", reason: "unexpected redirect; not followed" };
      let pass = false;
      let observation;
      if (path === "/api/health" && status === 200 && jsonType.test(type)) {
        const data = await res.json();
        pass = data.ok === true && Number.isInteger(data.listings) && data.listings > 0 && /no-store/i.test(headers.get("cache-control") || "");
      } else if (path === "/api/profile/signup-status") {
        if (status === 404 && mode === "live-baseline") {
          return { path, status, verdict: "release-gap", reason: "new signup authority route absent in current baseline" };
        }
        if (status === 401 && jsonType.test(type)) {
          const data = await res.json();
          pass = Object.keys(data).length === 1 && data.reason === "signed-out" && indexBlocked(headers);
        }
      } else if (status === 200) {
        const body = await res.text();
        if (path === "/signup") pass = signupValid.test(body) && indexBlocked(headers);
        if (path === "/privacy") {
          pass = policyValid.test(body);
          if (mode === "staging") pass &&= indexBlocked(headers) || /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*\bnoindex\b/i.test(body);
        }
        if (path === "/robots.txt") {
          pass = /^User-Agent:\s*\*/im.test(body);
        }
        if (path === "/sitemap.xml") {
          const locs = [...body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map((m) => new URL(m[1]));
          const kind = /<sitemapindex\b/i.test(body) ? "sitemap-index" : /<urlset\b/i.test(body) ? "urlset" : "unknown";
          observation = { sitemapKind: kind, entries: locs.length };
          pass = kind !== "unknown" && locs.length > 0 && locs.every((url) => !url.username && !url.password && url.origin === origin.origin && !/^\/(?:admin|api|app|auth|onboarding|signup|login|verify)(?:\/|$)/i.test(url.pathname));
        }
      }
      return { path, status, verdict: pass ? "pass" : "fail", ...observation };
    } catch {
      return { path, status: null, verdict: "fail", reason: "network or response validation failed" };
    }
  }));
  return {
    mode, origin: origin.origin, checks,
    publicChecksPassed: checks.every(({ verdict }) => verdict === "pass"),
    releaseApproved: false,
    untested: ["deployment commit and stage isolation", "schema and hosted account journey", "hosted Google/SMTP", "Paystack test-mode webhook and rollback"],
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const result = await checkPublicRelease(process.argv[2], process.argv[3]);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.publicChecksPassed ? 0 : result.checks.some(({ verdict }) => verdict === "fail") ? 1 : 2;
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
