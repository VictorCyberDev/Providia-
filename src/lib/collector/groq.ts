/**
 * Minimal Groq client for the collector (server only). Groq's free plan gives each model its own daily token
 * allowance (about 200k), so the collector uses models that AI help doesn't, one after another:
 * gpt-oss-20b first, then Qwen when that day's allowance is used up.
 */
const MODELS: Array<{ id: string; extra: Record<string, unknown> }> = [
  { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low", include_reasoning: false } },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" } },
];
const exhausted = new Set<string>();

export class RateLimited extends Error {}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Returns parsed JSON, or null if the model's reply wasn't usable. Throws RateLimited when every model is out for the day. */
export async function groqJSON<T>(system: string, user: string, opts: { maxTokens?: number } = {}): Promise<T | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new Error("GROQ_API_KEY missing");
  for (const m of MODELS) {
    if (exhausted.has(m.id)) continue;
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: m.id,
          temperature: 0.1,
          max_completion_tokens: opts.maxTokens ?? 1500,
          response_format: { type: "json_object" },
          ...m.extra,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
        signal: AbortSignal.timeout(90_000),
      });
      if (res.status === 429) {
        const body = await res.text();
        if (/per day/i.test(body)) {
          exhausted.add(m.id); // this model is done for today; try the next one
          break;
        }
        const wait = Number(res.headers.get("retry-after") ?? "20");
        await sleep(Math.min(Math.max(wait, 1), 65) * 1000 + 500); // per-minute limit: wait it out
        continue;
      }
      if (!res.ok) return null;
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content ?? "";
      const json = text.match(/[[{][\s\S]*[\]}]/)?.[0];
      if (!json) return null;
      try {
        return JSON.parse(json) as T;
      } catch {
        return null;
      }
    }
  }
  throw new RateLimited("all collector models are out of tokens for today");
}

/**
 * A Groq web search (gpt-oss-20b with browser_search). Uses a lot of tokens, so the collector calls it
 * only twice a day. Returns parsed JSON or null; never throws for quota problems.
 */
export async function groqSearchJSON<T>(prompt: string): Promise<T | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "openai/gpt-oss-20b",
      reasoning_effort: "low",
      max_completion_tokens: 2500,
      tools: [{ type: "browser_search" }],
      messages: [
        { role: "system", content: "You find opportunity announcements on the web. Reply with JSON only, no prose." },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const data = (await res.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }> } | null;
  const json = data?.choices?.[0]?.message?.content?.match(/[[{][\s\S]*[\]}]/)?.[0];
  try {
    return json ? (JSON.parse(json) as T) : null;
  } catch {
    return null;
  }
}
