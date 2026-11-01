/**
 * One small OpenAI-compatible chat client for growth work, on the Groq key the app already uses (GROQ_API_KEY). No other vendor.
 * Timeouts and a single bounded retry; never logs prompts, fetched page bodies or keys.
 */
export interface LlmConfig { provider: "groq"; key: string; url: string; model: string }

export function llmConfig(env: Record<string, string | undefined> = process.env): LlmConfig | null {
  if (!env.GROQ_API_KEY) return null;
  return { provider: "groq", key: env.GROQ_API_KEY, url: "https://api.groq.com/openai/v1/chat/completions", model: env.GROWTH_GROQ_MODEL || "openai/gpt-oss-20b" };
}

export class LlmError extends Error {
  constructor(public code: "not_configured" | "timeout" | "http" | "empty" | "bad_json", message: string) {
    super(message);
  }
}

/** Extract the first JSON value from a model reply, tolerating a markdown fence. Throws LlmError("bad_json"). */
export function parseJsonReply(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = /[\[{][\s\S]*[\]}]/.exec(t);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        /* fall through */
      }
    }
    throw new LlmError("bad_json", "model reply was not valid JSON");
  }
}

const safeProviderError = async (res: Response) => {
  // Provider errors are useful operational evidence, but never store a full
  // response body. Strip whitespace and cap aggressively so prompts/keys cannot
  // accidentally become part of job summaries.
  const raw = await res.text().catch(() => "");
  const compact = raw.replace(/\s+/g, " ").slice(0, 240);
  return `provider answered ${res.status}${compact ? `: ${compact}` : ""}`;
};

export async function chatJson(cfg: LlmConfig | null, system: string, user: string, opts: { timeoutMs?: number; retries?: number; fetchImpl?: typeof fetch } = {}): Promise<unknown> {
  if (!cfg) throw new LlmError("not_configured", "no LLM key configured");
  const f = opts.fetchImpl ?? fetch;
  let last: unknown;
  for (let attempt = 0; attempt <= (opts.retries ?? 1); attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 45_000);
    try {
      const res = await f(cfg.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.2,
          max_completion_tokens: 3000,
          ...(cfg.model.startsWith("openai/gpt-oss") ? { reasoning_effort: "low", include_reasoning: false } : {}),
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
        }),
        signal: ctl.signal,
      });
      if (!res.ok) throw new LlmError("http", await safeProviderError(res));
      const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = body.choices?.[0]?.message?.content;
      if (!text) throw new LlmError("empty", "empty model reply");
      return parseJsonReply(text);
    } catch (e) {
      last = e instanceof LlmError ? e : (e as Error).name === "AbortError" ? new LlmError("timeout", "model call timed out") : new LlmError("http", "network failure");
      if (last instanceof LlmError && (last.code === "bad_json" || last.code === "not_configured")) break;
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
}
