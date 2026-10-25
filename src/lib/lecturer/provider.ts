/**
 * Model provider abstraction for the lecturer. Reuses the repo's existing AI provider (Groq, same model and key
 * as src/app/api/ai/**). Tests inject a fake; nothing here is imported by client code.
 */
export interface LecturerProvider {
  /** Returns the raw model text (expected to be one JSON object). Throws or rejects on any failure. */
  complete(input: { system: string; user: string; maxTokens: number; signal?: AbortSignal }): Promise<string>;
}

export const LECTURER_MODEL = "openai/gpt-oss-120b";

export function groqProvider(key: string | undefined = process.env.GROQ_API_KEY): LecturerProvider | null {
  if (!key) return null;
  return {
    async complete({ system, user, maxTokens, signal }) {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: LECTURER_MODEL,
          temperature: 0.4,
          reasoning_effort: "low",
          include_reasoning: false,
          max_completion_tokens: maxTokens,
          response_format: { type: "json_object" },
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
        }),
        signal: signal ?? AbortSignal.timeout(30_000),
      });
      if (!res.ok) throw new Error(`provider ${res.status}`);
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content;
      if (!text) throw new Error("empty provider reply");
      return text;
    },
  };
}
