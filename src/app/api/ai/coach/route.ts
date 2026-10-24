import { planFromRequest } from "@/lib/plan-server";
import { userClient } from "@/lib/supabase/server";

/**
 * AI coaching, returned as JSON:
 *   interview-questions: likely panel questions for a scholarship (or a general set)
 *   interview-feedback:  feedback on one spoken or typed answer
 *   statement-check:     a personal statement scored against what the panel looks for
 *   cv-polish:           rough notes about one role turned into CV bullet points
 * Free: 1 interview session, 1 statement check and 1 CV a month (ai_take_feature). Plus: no monthly limit.
 * Everyone: the shared daily AI allowance (ai_take).
 */
export const dynamic = "force-dynamic";
const MODEL = "openai/gpt-oss-120b";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const cut = (s: unknown, n: number) => String(s ?? "").slice(0, n).trim();
const list = (v: unknown, n: number, len = 300) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, n).map((x: string) => x.trim().slice(0, len)) : []);

const NO_INVENT = "Never invent facts about the student. Plain, warm British English. No markdown.";
const FEATURE = { "interview-questions": "interview", "interview-feedback": "interview", "statement-check": "statement-check", "cv-polish": "cv" } as const;
type Task = keyof typeof FEATURE;

function scholarship(b: Record<string, unknown>): string {
  const s = (b.scholarship ?? null) as Record<string, unknown> | null;
  if (!s) return "No specific scholarship: a general competitive scholarship panel.";
  return `Scholarship: ${cut(s.title, 200)} by ${cut(s.provider, 120)}. ${cut(s.summary, 400)}${s.criteria ? `\nWhat they look for: ${cut(s.criteria, 600)}` : ""}`;
}

function profile(b: Record<string, unknown>): string {
  const p = (b.profile ?? {}) as Record<string, unknown>;
  return [p.level && `Level: ${cut(p.level, 40)}`, p.course && `Course: ${cut(p.course, 80)}`, p.institution && `School: ${cut(p.institution, 120)}`, p.country && `Country: ${cut(p.country, 4)}`].filter(Boolean).join(". ");
}

function prompt(task: Task, b: Record<string, unknown>): { system: string; user: string; tokens: number } {
  switch (task) {
    case "interview-questions":
      return {
        system: `You are an experienced scholarship interview panellist. Write 6 questions this panel is likely to ask, in the order a real interview would flow: an opener, motivation for this award, a past achievement, leadership or teamwork, a field-specific or scenario question, and plans after the award. Each under 25 words. ${NO_INVENT} Reply as JSON: {"questions": ["..."]}.`,
        user: `${scholarship(b)}\nStudent: ${profile(b) || "not given"}`,
        tokens: 700,
      };
    case "interview-feedback":
      return {
        system: `You coach students for scholarship interviews. Judge the answer (it may be a transcript of speech) for relevance, specific evidence, structure (situation, action, result), and how well it links to the award. Be honest and kind. Give a score from 1 to 5, up to 2 strengths, up to 3 specific improvements, and one tip for saying it out loud. Quote the student's own words when helpful. If the answer is empty or off-topic, say so. ${NO_INVENT} Reply as JSON: {"score": 1-5, "strengths": ["..."], "improve": ["..."], "tip": "..."}.`,
        user: `${scholarship(b)}\nQuestion: ${cut(b.question, 300)}\nAnswer: ${cut(b.answer, 4000)}`,
        tokens: 700,
      };
    case "statement-check":
      return {
        system: `You review scholarship personal statements the way a selection panel reads them. Score the statement 1 to 5 on each of: "Answers the prompt", "Specific evidence", "Fit with this award", "Clear goals and impact", "Structure and flow", "Voice and authenticity". One short comment for each, quoting the text where useful. Then the single strongest line, and up to 4 concrete fixes in priority order (what to change and where). Do not rewrite the statement. ${NO_INVENT} Reply as JSON: {"overall": "one sentence", "criteria": [{"name": "...", "score": 1-5, "comment": "..."}], "strongest": "...", "fixes": ["..."]}.`,
        user: `${scholarship(b)}\nPrompt: ${cut(b.prompt, 500) || "Personal statement"}${b.words ? ` (limit ${Number(b.words) || ""} words)` : ""}\nStatement:\n${cut(b.text, 9000)}`,
        tokens: 1200,
      };
    case "cv-polish":
      return {
        system: `You help a student write their CV. Turn their rough notes about one role or activity into 2 to 4 strong CV bullet points: start with an action verb, keep each under 25 words, keep every number and fact they gave, and add nothing they did not say (no invented numbers). Reply as JSON: {"bullets": ["..."]}.`,
        user: `Role: ${cut(b.role, 120)}\nOrganisation: ${cut(b.org, 120)}\nNotes: ${cut(b.notes, 2000)}`,
        tokens: 500,
      };
  }
}

function shape(task: Task, out: Record<string, unknown>) {
  switch (task) {
    case "interview-questions":
      return { questions: list(out.questions, 8, 240) };
    case "interview-feedback":
      return { score: Math.max(1, Math.min(5, Math.round(Number(out.score) || 1))), strengths: list(out.strengths, 2), improve: list(out.improve, 3), tip: cut(out.tip, 300) };
    case "statement-check":
      return {
        overall: cut(out.overall, 300),
        criteria: (Array.isArray(out.criteria) ? out.criteria : []).slice(0, 6).map((c: Record<string, unknown>) => ({ name: cut(c?.name, 60), score: Math.max(1, Math.min(5, Math.round(Number(c?.score) || 1))), comment: cut(c?.comment, 300) })),
        strongest: cut(out.strongest, 300),
        fixes: list(out.fixes, 4),
      };
    case "cv-polish":
      return { bullets: list(out.bullets, 4, 220) };
  }
}

export async function POST(request: Request) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return json(503, { reason: "off" });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const task = b?.task as Task | undefined;
  if (!b || !task || !(task in FEATURE)) return json(400, { reason: "bad-request" });
  const ref = cut(b.ref, 80);
  if (!ref) return json(400, { reason: "bad-request" });
  if ((task === "interview-feedback" && !cut(b.answer, 5)) || (task === "statement-check" && cut(b.text, 9000).split(/\s+/).length < 60) || (task === "cv-polish" && !cut(b.notes, 5))) {
    return json(400, { reason: "too-short" });
  }

  const who = await planFromRequest(request);
  if (!who.signedIn || !who.token) return json(401, { reason: "signed-out" });
  const sb = userClient(who.token);
  const { data: day } = await sb.rpc("ai_take", { p_limit: 40 });
  const d = day as { ok?: boolean; reason?: string } | null;
  if (!d?.ok) return json(d?.reason === "limit" ? 429 : 401, { reason: d?.reason ?? "signed-out" });
  if (!who.plus && !who.admin) {
    const { data } = await sb.rpc("ai_take_feature", { p_feature: FEATURE[task], p_ref: ref, p_free_limit: 1 });
    const r = data as { ok?: boolean; reason?: string; used?: number; limit?: number } | null;
    if (!r?.ok) return json(402, { reason: r?.reason ?? "free-feature", feature: FEATURE[task], used: r?.used, limit: r?.limit });
  }

  const p = prompt(task, b);
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, temperature: 0.3, reasoning_effort: "low", include_reasoning: false, max_completion_tokens: p.tokens, response_format: { type: "json_object" }, messages: [{ role: "system", content: p.system }, { role: "user", content: p.user }] }),
    signal: AbortSignal.timeout(45_000),
  }).catch(() => null);
  if (!res?.ok) return json(502, { reason: "busy" });
  const data = (await res.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }> } | null;
  try {
    return json(200, { ...shape(task, JSON.parse(data?.choices?.[0]?.message?.content ?? "{}") as Record<string, unknown>), plus: who.plus || who.admin });
  } catch {
    return json(502, { reason: "busy" });
  }
}
