"use client";
import { toast } from "@/components/ui/Toast";
import { supabase } from "@/lib/supabase/client";
import type { AiService, AiStreamOptions } from "../types";
import { demoAi } from "../demo/ai";

/**
 * AI drafting through /api/ai (Groq on the server). If AI can't answer (signed out, daily limit, busy),
 * drafts fall back to the built-in templates that only rearrange the person's own words, and a toast says why.
 */
type Outcome = "ok" | "signed-out" | "limit" | "busy" | "aborted" | "plus-only" | "free-limit" | "free-letters";

async function run(body: object, opts: AiStreamOptions): Promise<Outcome> {
  const { data } = (await supabase()?.auth.getSession()) ?? { data: { session: null } };
  const token = data.session?.access_token;
  if (!token) return "signed-out";
  let res: Response;
  try {
    res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: opts.signal });
  } catch {
    return opts.signal?.aborted ? "aborted" : "busy";
  }
  if (res.status === 429) return "limit";
  if (res.status === 402) {
    const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason;
    return reason === "plus-only" ? "plus-only" : reason === "free-letters" ? "free-letters" : "free-limit";
  }
  if (res.status === 401) return "signed-out";
  if (!res.ok || !res.body) return "busy";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let any = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const piece = decoder.decode(value, { stream: true });
      if (piece) {
        any = true;
        opts.onToken(piece);
      }
    }
  } catch {
    return opts.signal?.aborted ? "aborted" : any ? "ok" : "busy";
  }
  return any ? "ok" : "busy";
}

const WHY: Record<Exclude<Outcome, "ok" | "aborted">, string> = {
  "signed-out": "Log in again to use AI help.",
  limit: "You’ve used today’s AI help. It resets at 1 am WAT.",
  busy: "AI help is busy right now. Try again in a minute.",
  "plus-only": "AI letter drafts are part of Plus.",
  "free-limit": "You’ve used this month’s 3 free AI drafts. Plus has no monthly limit on drafts.",
  "free-letters": "You’ve used this month’s 5 free letters. Plus has no monthly limit on letters.",
};

/** Runs the AI request; if it fails before any text arrived, tells the person why and uses the fallback. */
async function withFallback(body: object, opts: AiStreamOptions, fallback: () => Promise<void>, label = "Here’s a template to start from.") {
  const outcome = await run(body, opts);
  if (outcome === "ok" || outcome === "aborted") return;
  toast(`${WHY[outcome]} ${label}`, { tone: "info" });
  await fallback();
}

export const remoteAi: AiService = {
  draft: (kind, input, opts) => withFallback({ task: "draft", kind, input }, opts, () => demoAi.draft(kind, input, opts)),
  async ask(question, ctx, opts) {
    const outcome = await run({ task: "ask", question, opportunityId: ctx.opportunityId, context: ctx.context }, opts);
    if (outcome === "ok" || outcome === "aborted") return;
    opts.onToken(`${WHY[outcome]} For facts about a scholarship, the official page is always the final word.`);
  },
  interview: (ctx) => demoAi.interview(ctx),
  statement: (ctx, opts) => withFallback({ task: "statement", ctx }, opts, () => demoAi.statement(ctx, opts), "Here’s a draft built from your own answers."),
  refine: (mode, ctx, opts) => withFallback({ task: "refine", mode, ctx }, opts, () => demoAi.refine(mode, ctx, opts), "Here’s a simple rewrite instead."),
  letter: (ctx, opts) => withFallback({ task: "letter", ctx }, opts, () => demoAi.letter(ctx, opts), "Here’s a draft built from your answers."),
};
