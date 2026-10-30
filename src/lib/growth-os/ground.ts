import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Prospect } from "@/domain/growth/prospect";

/**
 * Grounding: a model can invent a plausible URL. Before a prospect is kept, at least one of its sources must load over https and
 * mention the prospect, and a contact detail must appear in what we actually fetched. Private and local addresses are refused (SSRF).
 */
const PRIVATE_V4 = /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
export function privateAddress(addr: string): boolean {
  if (isIP(addr) === 4) return PRIVATE_V4.test(addr);
  const a = addr.toLowerCase();
  return a === "::1" || a === "::" || a.startsWith("fc") || a.startsWith("fd") || a.startsWith("fe80") || a.startsWith("::ffff:127.") || a.startsWith("::ffff:10.") || a.startsWith("::ffff:192.168.");
}

export async function hostAllowed(url: string, resolve: (h: string) => Promise<string[]> = async (h) => (await lookup(h, { all: true })).map((r) => r.address)): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || /^(localhost|.*\.(local|internal|localhost))$/i.test(u.hostname)) return false;
  if (isIP(u.hostname)) return !privateAddress(u.hostname);
  try {
    const addrs = await resolve(u.hostname);
    return addrs.length > 0 && addrs.every((a) => !privateAddress(a));
  } catch {
    return false;
  }
}

export async function fetchText(url: string, f: typeof fetch, allowed: typeof hostAllowed): Promise<string | null> {
  if (!(await allowed(url))) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await f(url, { redirect: "manual", signal: ctl.signal, headers: { "User-Agent": "ProvidiaGrowthBot/1.0 (+https://providia.app)" } });
    if (res.status !== 200) return null;
    const type = res.headers.get("content-type") ?? "";
    if (!/text\/html|text\/plain|application\/xhtml/.test(type)) return null;
    return (await res.text()).slice(0, 200_000).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 3);

/** Returns the prospect with unverifiable contact removed, or null when no source loaded and mentioned it. */
export async function groundProspect(p: Prospect, f: typeof fetch = fetch, allowed: typeof hostAllowed = hostAllowed): Promise<Prospect | null> {
  const want = tokens(p.organization ?? p.name);
  const texts: string[] = [];
  for (const url of p.source_urls.slice(0, 3)) {
    const t = await fetchText(url, f, allowed);
    if (t) texts.push(t);
  }
  if (!texts.length) return null;
  const hay = texts.join(" ").toLowerCase();
  const hits = want.filter((t) => hay.includes(t)).length;
  if (want.length && hits < Math.min(2, want.length)) return null;
  const contact = p.contact_public && hay.includes(p.contact_public.toLowerCase()) ? p.contact_public : null;
  return { ...p, contact_public: contact, contact_source: contact ? p.contact_source : null };
}
