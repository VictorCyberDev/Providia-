import { fetchText, hostAllowed } from "./ground";
import type { Mission } from "@/domain/growth/prospect";

/**
 * Real web discovery. The model never invents the web: a search provider returns real result URLs, we fetch the pages ourselves, and only
 * then does the model read the fetched text (as untrusted data) to extract structured prospects whose sources must be among those pages.
 * Provider: Brave Search API when BRAVE_SEARCH_API_KEY is set. Without a key there is no search provider and the worker says so.
 */
export interface SearchHit { url: string; title: string; snippet: string }
export interface SearchProvider { id: string; search(query: string, limit: number): Promise<SearchHit[]> }

/** Groq's built-in browser_search tool (already used by the collector). The URLs come from a real search run by Groq's tool; we still fetch and read every page ourselves. */
export function groqBrowserSearch(env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch): SearchProvider | null {
  const key = env.GROQ_API_KEY;
  if (!key) return null;
  return {
    id: "groq_browser_search",
    async search(query, limit) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 90_000);
      try {
        const res = await f("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: "openai/gpt-oss-20b", reasoning_effort: "low", max_completion_tokens: 1500, tools: [{ type: "browser_search" }], messages: [{ role: "system", content: "You run web searches. Reply with JSON only: {\"results\":[{\"title\":\"...\",\"url\":\"...\",\"snippet\":\"...\"}]}. Only pages you actually found." }, { role: "user", content: `Search the web for: ${query}. Return up to ${Math.min(limit, 8)} distinct organisation or community pages (not lists, not social networks).` }] }),
          signal: ctl.signal,
        });
        if (!res.ok) return [];
        const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const m = j.choices?.[0]?.message?.content?.match(/\{[\s\S]*\}/)?.[0];
        const parsed = m ? (JSON.parse(m) as { results?: Array<{ title?: string; url?: string; snippet?: string }> }) : null;
        return (parsed?.results ?? []).filter((r) => typeof r.url === "string").map((r) => ({ url: r.url as string, title: String(r.title ?? "").slice(0, 200), snippet: String(r.snippet ?? "").slice(0, 300) }));
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Brave Search API when BRAVE_SEARCH_API_KEY is set (a dedicated search index); otherwise the Groq browser search the app already uses. */
export function searchProvider(env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch): SearchProvider | null {
  const key = env.BRAVE_SEARCH_API_KEY;
  if (!key) return groqBrowserSearch(env, f);
  return {
    id: "brave",
    async search(query, limit) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 10_000);
      try {
        const res = await f(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.min(20, limit)}`, { headers: { Accept: "application/json", "X-Subscription-Token": key }, signal: ctl.signal });
        if (!res.ok) return [];
        const j = (await res.json()) as { web?: { results?: Array<{ url?: string; title?: string; description?: string }> } };
        return (j.web?.results ?? []).filter((r) => r.url).map((r) => ({ url: r.url as string, title: String(r.title ?? "").slice(0, 200), snippet: String(r.description ?? "").replace(/<[^>]+>/g, "").slice(0, 300) }));
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Search queries per mission, built from our own priority markets. No model involved. */
export function queriesFor(mission: Mission, countries: readonly string[], names: (c: string) => string): string[] {
  const where = countries.length ? countries.slice(0, 2).map(names) : ["worldwide"];
  const t: Record<Mission, (w: string) => string[]> = {
    market_priority: (w) => [`student community newsletter scholarships ${w}`],
    organization: (w) => [`student society scholarships careers events ${w}`, `scholarship community students ${w}`],
    campus: (w) => [`university careers office international students funding ${w}`, `student union societies careers ${w}`],
    ambassador: (w) => [`student ambassador programme society president university ${w}`],
    creator: (w) => [`study abroad scholarships youtube channel creator ${w}`, `career advice students creator ${w}`],
    institutional_buyer: (w) => [`student development programme foundation scholarships ${w}`, `university partnership student career platform ${w}`],
  };
  return where.flatMap((w) => t[mission](w)).slice(0, 3);
}

const SKIP_HOST = /(^|\.)(facebook|instagram|twitter|x|linkedin|tiktok|youtube|wikipedia|reddit|pinterest)\.com$/i;

export interface FetchedPage { url: string; title: string; text: string }

/** Search, de-duplicate by host, fetch each page ourselves (https only, public addresses only), keep readable text. */
export async function discoverPages(p: SearchProvider, queries: readonly string[], opts: { maxPages: number; seenHosts?: ReadonlySet<string>; f?: typeof fetch; allowed?: typeof hostAllowed }): Promise<{ pages: FetchedPage[]; candidates: number }> {
  const hits: SearchHit[] = [];
  for (const q of queries) hits.push(...(await p.search(q, 10)));
  const hosts = new Set(opts.seenHosts ?? []);
  const picked: SearchHit[] = [];
  for (const h of hits) {
    let host: string;
    try {
      host = new URL(h.url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    if (SKIP_HOST.test(host) || hosts.has(host)) continue;
    hosts.add(host);
    picked.push(h);
  }
  const pages: FetchedPage[] = [];
  for (const h of picked) {
    if (pages.length >= opts.maxPages) break;
    const text = await fetchText(h.url, opts.f ?? fetch, opts.allowed ?? hostAllowed);
    if (text && text.length > 200) pages.push({ url: h.url, title: h.title, text: text.slice(0, 3500) });
  }
  return { pages, candidates: picked.length };
}
