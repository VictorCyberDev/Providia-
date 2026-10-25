import type { MetadataRoute } from "next";

/**
 * Deliberate crawler policy. Search inclusion, AI answer/agent discovery, user-triggered fetching and model training
 * are four different permissions and are decided separately here. Only user agents that their operators document
 * publicly are named (sources below); nothing is guessed. robots.txt is advisory, so it is not a security control.
 *
 *  1. Search indexing: every other agent, including Googlebot, Bingbot and Applebot, falls under "*" and is allowed.
 *     Public pages stay crawlable so a page-level noindex can be seen; only /api/ (except /api/public/) and /admin are blocked.
 *  2. AI search and answer engines (they index pages so Providia can be cited and linked): ALLOWED.
 *       OAI-SearchBot   https://platform.openai.com/docs/bots
 *       Claude-SearchBot Anthropic crawler documentation on support.claude.com ("Does Anthropic crawl data from the web")
 *       PerplexityBot   https://docs.perplexity.ai/guides/bots
 *  3. User-triggered agents (fetch a page because a person asked an assistant about it): ALLOWED.
 *       ChatGPT-User    https://platform.openai.com/docs/bots
 *       Claude-User     Anthropic crawler documentation (same page)
 *       Perplexity-User https://docs.perplexity.ai/guides/bots
 *  4. Model-training collection: owner decision, DISCOVERY_AI_TRAINING=allow|disallow, default DISALLOW.
 *       GPTBot          https://platform.openai.com/docs/bots
 *       ClaudeBot       Anthropic crawler documentation (same page)
 *       Google-Extended https://developers.google.com/search/docs/crawling-indexing/overview-google-crawlers (control token; does not affect Search ranking or indexing)
 *       Applebot-Extended https://support.apple.com/en-us/119829 (control token; Applebot search crawling continues)
 *       CCBot           https://commoncrawl.org/ccbot
 *
 * A robots.txt group that names an agent replaces the "*" group for that agent, so every group repeats the path rules.
 */
export const BLOCKED_PATHS = ["/api/", "/admin"] as const;
export const OPEN_API_PATHS = ["/api/public/"] as const;

export const AI_SEARCH_AGENTS = ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"] as const;
export const AI_USER_AGENTS = ["ChatGPT-User", "Claude-User", "Perplexity-User"] as const;
export const AI_TRAINING_AGENTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"] as const;

export type TrainingPolicy = "allow" | "disallow";
export const trainingPolicy = (raw: string | undefined | null = process.env.DISCOVERY_AI_TRAINING): TrainingPolicy => (raw?.trim().toLowerCase() === "allow" ? "allow" : "disallow");

export function buildRobots(options: { siteUrl: string; training?: TrainingPolicy; listEntitySitemapIndex?: boolean }): MetadataRoute.Robots {
  const training = options.training ?? trainingPolicy();
  const open = { allow: ["/", ...OPEN_API_PATHS], disallow: [...BLOCKED_PATHS] };
  type Rule = { userAgent: string | string[]; allow?: string | string[]; disallow?: string | string[] };
  const rules: Rule[] = [
    { userAgent: "*", ...open },
    { userAgent: [...AI_SEARCH_AGENTS], ...open },
    { userAgent: [...AI_USER_AGENTS], ...open },
    training === "allow" ? { userAgent: [...AI_TRAINING_AGENTS], ...open } : { userAgent: [...AI_TRAINING_AGENTS], disallow: "/" },
  ];
  const sitemap = [`${options.siteUrl}/sitemap.xml`, ...(options.listEntitySitemapIndex ? [`${options.siteUrl}/sitemaps/entities/index.xml`] : [])];
  return { rules, sitemap };
}
