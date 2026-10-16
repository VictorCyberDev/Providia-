import { createClient } from "@supabase/supabase-js";
import { buildMessages, isAiTask } from "@/lib/ai/prompts";

/**
 * AI drafting and Ask, streamed as plain text. The Groq key stays on the server.
 * Signed-in people only; each person gets AI_DAILY_LIMIT requests a day (counted in Supabase by ai_take).
 * Nothing sent here is stored by Providia.
 */
const MODEL = "openai/gpt-oss-120b";
// Asked for 40, but ai_take() clamps the cap to 20 a day (supabase/migrations/0003_ai_usage.sql: least(..., 20)).
const AI_DAILY_LIMIT = 40;
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const key = process.env.GROQ_API_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !url || !anon) return json(503, { reason: "off" });

  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { reason: "signed-out" });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { reason: "bad-request" });
  }
  if (!isAiTask(body) || JSON.stringify(body).length > 40_000) return json(400, { reason: "bad-request" });

  // The user's own token: ai_take() counts against auth.uid(), so nobody can spend someone else's allowance.
  const sb = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: take, error } = await sb.rpc("ai_take", { p_limit: AI_DAILY_LIMIT });
  if (error) return json(401, { reason: "signed-out" });
  const t = take as { ok: boolean; reason?: string; used?: number; limit?: number };
  if (!t.ok) return json(t.reason === "limit" ? 429 : 401, { reason: t.reason, limit: t.limit });

  // Plans are checked here, on the server: Free gets 5 letters and 3 statement drafts a month; Plus has no monthly limit (the daily allowance below still applies).
  if (body.task === "letter") {
    const { data: d } = await sb.rpc("ai_take_letter", { p_letter_id: body.ctx.letterId ?? "", p_free_limit: 5 });
    if (!(d as { ok?: boolean } | null)?.ok) return json(402, { reason: "free-letters" });
  }
  if (body.task === "statement" || (body.task === "refine" && body.mode === "regenerate")) {
    const { data: d } = await sb.rpc("ai_take_draft", { p_free_limit: 3 });
    if (!(d as { ok?: boolean } | null)?.ok) return json(402, { reason: "free-limit" });
  }

  const { messages, maxTokens } = buildMessages(body);
  const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, stream: true, messages, max_completion_tokens: maxTokens, temperature: 0.3, reasoning_effort: "medium", include_reasoning: false }),
    signal: request.signal,
  }).catch(() => null);
  if (!upstream?.ok || !upstream.body) return json(upstream?.status === 429 ? 503 : 502, { reason: "busy" });

  // Groq sends server-sent events; pass on just the text.
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  const text = upstream.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const data = line.startsWith("data:") ? line.slice(5).trim() : "";
          if (!data || data === "[DONE]") continue;
          try {
            const piece = JSON.parse(data)?.choices?.[0]?.delta?.content;
            if (piece) controller.enqueue(encoder.encode(piece));
          } catch {
            /* partial or keep-alive line */
          }
        }
      },
    }),
  );
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-AI-Used": String(t.used ?? ""), "X-AI-Limit": String(t.limit ?? AI_DAILY_LIMIT) },
  });
}
