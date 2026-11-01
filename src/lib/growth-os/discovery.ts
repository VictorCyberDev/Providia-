import { fetchText, hostAllowed } from "./ground";
import type { Mission } from "@/domain/growth/prospect";

/**
 * Real web discovery. A search provider returns real result URLs, we fetch the
 * pages ourselves, and only then does the model read fetched text to extract
 * structured prospects. Provider failures are surfaced as bounded diagnostics;
 * a failed search must never masquerade as "no prospects exist" or abort every
 * remaining query in the run.
 */
export interface SearchHit { url: string; title: string; snippet: string }
export interface SearchProvider { id: string; search(query: string, limit: number): Promise<SearchHit[]> }
export class SearchError extends Error {
  constructor(public provider: string, public code: "timeout" | "http" | "bad_response", message: string) { super(message); }
}

const safeProviderError = async (res: Response) => {
  const raw = await res.text().catch(() => "");
  return `status ${res.status}${raw ? `: ${raw.replace(/\s+/g, " ").slice(0, 180)}` : ""}`;
};

/** Groq built-in browser search. URLs come from a real server-side search; we still fetch every selected page ourselves. */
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
          body: JSON.stringify({
            model: env.GROWTH_GROQ_SEARCH_MODEL || "openai/gpt-oss-20b",
            reasoning_effort: "low",
            temperature: 0.2,
            max_completion_tokens: 1800,
            tool_choice: "required",
            tools: [{ type: "browser_search" }],
            messages: [{ role: "user", content: `Search the live web for: ${query}. Return JSON only with this shape: {"results":[{"title":"...","url":"https://...","snippet":"..."}]}. Return at most ${Math.min(limit, 8)} distinct official organisation, university, community or creator pages. Exclude listicles and social-network profile pages. Use only URLs actually found by browser search.` }],
          }),
          signal: ctl.signal,
        });
        if (!res.ok) throw new SearchError("groq_browser_search", "http", await safeProviderError(res));
        const j = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const content = j.choices?.[0]?.message?.content ?? "";
        const m = content.match(/\{[\s\S]*\}/)?.[0];
        if (!m) throw new SearchError("groq_browser_search", "bad_response", "search returned no parseable JSON object");
        let parsed: { results?: Array<{ title?: string; url?: string; snippet?: string }> };
        try { parsed = JSON.parse(m); } catch { throw new SearchError("groq_browser_search", "bad_response", "search returned invalid JSON"); }
        return (parsed.results ?? []).filter((r) => typeof r.url === "string" && /^https:\/\//i.test(r.url)).map((r) => ({ url: r.url as string, title: String(r.title ?? "").slice(0, 200), snippet: String(r.snippet ?? "").slice(0, 300) }));
      } catch (e) {
        if (e instanceof SearchError) throw e;
        if ((e as Error).name === "AbortError") throw new SearchError("groq_browser_search", "timeout", "search timed out");
        throw new SearchError("groq_browser_search", "http", "search network failure");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** Brave Search API when configured; otherwise use the existing Groq browser-search capability. */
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
        if (!res.ok) throw new SearchError("brave", "http", await safeProviderError(res));
        const j = (await res.json()) as { web?: { results?: Array<{ url?: string; title?: string; description?: string }> } };
        return (j.web?.results ?? []).filter((r) => r.url && /^https:\/\//i.test(r.url)).map((r) => ({ url: r.url as string, title: String(r.title ?? "").slice(0, 200), snippet: String(r.description ?? "").replace(/<[^>]+>/g, "").slice(0, 300) }));
      } catch (e) {
        if (e instanceof SearchError) throw e;
        if ((e as Error).name === "AbortError") throw new SearchError("brave", "timeout", "search timed out");
        throw new SearchError("brave", "http", "search network failure");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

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
export interface DiscoveryResult { pages: FetchedPage[]; candidates: number; errors: string[] }

/** Search, de-duplicate by host, fetch each page ourselves (https only, public addresses only), keep readable text. */
export async function discoverPages(p: SearchProvider, queries: readonly string[], opts: { maxPages: number; seenHosts?: ReadonlySet<string>; f?: typeof fetch; allowed?: typeof hostAllowed }): Promise<DiscoveryResult> {
  const hits: SearchHit[] = [];
  const errors: string[] = [];
  for (const q of queries) {
    try {
      hits.push(...(await p.search(q, 10)));
    } catch (e) {
      if (e instanceof SearchError) errors.push(`${e.provider}:${e.code}:${e.message.slice(0, 220)}`);
      else errors.push(`${p.id}:error:${(e instanceof Error ? e.message : "unknown search error").slice(0, 220)}`);
    }
  }
  const hosts = new Set(opts.seenHosts ?? []);
  const picked: SearchHit[] = [];
  for (const h of hits) {
    let host: string;
    try { host = new URL(h.url).hostname.replace(/^www\./, ""); } catch { continue; }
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
  return { pages, candidates: picked.length, errors };
}
