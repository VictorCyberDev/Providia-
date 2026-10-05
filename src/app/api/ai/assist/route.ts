import { createClient } from "@supabase/supabase-js";

/**
 * Small AI helpers for the guided interviews (letters and statements), returned as JSON:
 *   followup: one short question that would make an answer more specific, or none
 *   tidy:     a spoken, rambling answer turned into clear notes, same facts, nothing added
 * Signed-in only; counts against the same daily AI allowance as drafts.
 */
const MODEL = "openai/gpt-oss-120b";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const cut = (s: unknown, n: number) => String(s ?? "").slice(0, n).trim();

const NO_INVENT = "Never invent facts, names, numbers or events. Plain British English.";

function prompt(task: string, b: Record<string, unknown>): { system: string; user: string } | null {
  const who = b.context === "statement" ? "a student writing their own scholarship personal statement" : "a student preparing notes for a referee who will write their recommendation letter";
  if (task === "followup") {
    return {
      system: `You help ${who}. Read the question and the student's answer. If one concrete detail the student is likely to know would make it much stronger (a number, a result, a timeframe, what they personally did, who benefited), ask ONE short, friendly follow-up question (max 20 words) about it. If the answer is already specific enough, or is empty, return null. ${NO_INVENT} Reply as JSON: {"followup": "..." or null}.`,
      user: `Question: ${cut(b.question, 300)}\nAnswer: ${cut(b.answer, 2000)}`,
    };
  }
  if (task === "tidy") {
    return {
      system: `You help ${who}. The answer below may be spoken aloud and messy. Rewrite it as clear, well-punctuated notes in the student's own first-person voice: keep every fact, remove filler words, repetition and false starts, fix grammar, and add nothing new. Under 120 words. ${NO_INVENT} Reply as JSON: {"text": "..."}.`,
      user: `Question: ${cut(b.question, 300)}\nAnswer: ${cut(b.answer, 3000)}`,
    };
  }
  return null;
}

export async function POST(request: Request) {
  const key = process.env.GROQ_API_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || !url || !anon) return json(503, { reason: "off" });
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json(401, { reason: "signed-out" });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const p = b && typeof b.task === "string" ? prompt(b.task, b) : null;
  if (!p) return json(400, { reason: "bad-request" });
  if (!cut(b!.answer, 10)) return json(200, { followup: null, text: "" });

  const sb = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: take, error } = await sb.rpc("ai_take", { p_limit: 40 });
  if (error) return json(401, { reason: "signed-out" });
  const t = take as { ok: boolean; reason?: string };
  if (!t.ok) return json(t.reason === "limit" ? 429 : 401, { reason: t.reason });

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, temperature: 0.2, reasoning_effort: "low", include_reasoning: false, max_completion_tokens: 600, response_format: { type: "json_object" }, messages: [{ role: "system", content: p.system }, { role: "user", content: p.user }] }),
    signal: AbortSignal.timeout(30_000),
  }).catch(() => null);
  if (!res?.ok) return json(502, { reason: "busy" });
  const data = (await res.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }> } | null;
  try {
    const out = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as { followup?: string | null; text?: string };
    const followup = typeof out.followup === "string" && out.followup.trim().length > 5 ? out.followup.trim().slice(0, 200) : null;
    return json(200, { followup, text: typeof out.text === "string" ? out.text.trim().slice(0, 1500) : "" });
  } catch {
    return json(502, { reason: "busy" });
  }
}
