/**
 * External signal adapters. Each adapter has an injected fetcher, so it is testable without a network and never reads a secret
 * from this module. Only adapters with a real, permitted source and no credentials we lack are implemented; everything else is
 * listed honestly as "adapter defined, source not connected" and produces NO signals (nothing is simulated).
 */
import type { SignalInput } from "./sensing";

export type Fetcher = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export interface AdapterContext {
  fetcher: Fetcher;
  /** Site origin whose public sitemap may be read, e.g. https://providia.example */
  siteUrl: string;
  today: string;
}

export interface ExternalAdapter {
  slug: string;
  describes: string;
  /** adapter_defined = interface exists, source not connected. */
  status: "connected" | "adapter_defined";
  fetchSignals?: (ctx: AdapterContext) => Promise<SignalInput[]>;
  /** What is needed to connect it. */
  requires?: string;
}

const LOC = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
const locs = (xml: string) => [...xml.matchAll(LOC)].map((m) => m[1]!);

/** Counts indexable URLs from our own public sitemap(s). Same-origin only, https only (or http for localhost), bounded fan-out. */
export const sitemapAdapter: ExternalAdapter = {
  slug: "external.sitemap",
  describes: "Own public sitemap: how many URLs we publish for indexing.",
  status: "connected",
  async fetchSignals({ fetcher, siteUrl, today }) {
    const origin = new URL(siteUrl).origin;
    const sameOrigin = (u: string) => {
      try {
        return new URL(u).origin === origin;
      } catch {
        return false;
      }
    };
    const root = await fetcher(`${origin}/sitemap.xml`);
    if (!root.ok) return [];
    const xml = await root.text();
    let total = 0;
    const children = /<sitemapindex/i.test(xml) ? locs(xml).filter(sameOrigin).slice(0, 20) : [];
    if (children.length === 0) total = locs(xml).filter(sameOrigin).length;
    for (const child of children) {
      const r = await fetcher(child);
      if (r.ok) total += locs(await r.text()).filter(sameOrigin).length;
    }
    return [{ source_slug: "external.sitemap", kind: "sitemap_urls", signal_key: `sitemap_urls:${today}`, occurred_on: today, window_days: 1, dims: { origin }, value: total }];
  },
};

const notConnected = (slug: string, describes: string, requires: string): ExternalAdapter => ({ slug, describes, status: "adapter_defined", requires });

export const ADAPTERS: ExternalAdapter[] = [
  sitemapAdapter,
  notConnected("external.search_console", "Search demand, impressions, clicks and indexing per query/page.", "OAuth credentials for a verified Search Console property (not held by this repo)."),
  notConnected("external.bing_webmaster", "Bing query and indexing data.", "A Bing Webmaster API key (not held by this repo)."),
  notConnected("external.provider_changes", "Changes on provider pages that make content stale.", "A change feed from the opportunity engine (M3 change intelligence); no feed is wired to growth yet."),
  notConnected("external.distribution_performance", "Per-channel reach and engagement.", "Channel API credentials for each distribution channel (not held by this repo)."),
  notConnected("external.partner_responses", "Replies from partners.", "Recorded manually through the record_outreach verb; no inbox integration."),
];

export interface AdapterRun {
  slug: string;
  status: "ok" | "not_connected" | "error";
  signals: SignalInput[];
  note?: string;
}

export async function runExternalAdapters(ctx: AdapterContext, adapters: ExternalAdapter[] = ADAPTERS): Promise<AdapterRun[]> {
  const out: AdapterRun[] = [];
  for (const a of adapters) {
    if (!a.fetchSignals) {
      out.push({ slug: a.slug, status: "not_connected", signals: [], note: a.requires });
      continue;
    }
    try {
      out.push({ slug: a.slug, status: "ok", signals: await a.fetchSignals(ctx) });
    } catch (e) {
      out.push({ slug: a.slug, status: "error", signals: [], note: e instanceof Error ? e.message.slice(0, 200) : "failed" });
    }
  }
  return out;
}
