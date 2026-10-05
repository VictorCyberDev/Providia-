"use client";
import { authHeader } from "@/lib/supabase/client";

/** Client for /api/ai/coach. Failure reasons: "free-feature" (Free allowance used), "limit" (daily), "signed-out", "off", "busy", "offline", "too-short". */
export interface InterviewFeedback {
  score: number;
  strengths: string[];
  improve: string[];
  tip: string;
}
export interface StatementCheck {
  overall: string;
  criteria: Array<{ name: string; score: number; comment: string }>;
  strongest: string;
  fixes: string[];
}

type Out<T> = { ok: true; data: T } | { ok: false; reason: string };

async function coach<T>(task: string, input: Record<string, unknown>): Promise<Out<T>> {
  const res = await fetch("/api/ai/coach", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ task, ...input }) }).catch(() => null);
  if (!res) return { ok: false, reason: "offline" };
  const b = (await res.json().catch(() => ({}))) as T & { reason?: string };
  return res.ok ? { ok: true, data: b } : { ok: false, reason: b.reason ?? "busy" };
}

export interface ScholarshipCtx {
  title: string;
  provider: string;
  summary: string;
  criteria?: string;
}

export const interviewQuestions = (ref: string, scholarship: ScholarshipCtx | null, profile: Record<string, string>) =>
  coach<{ questions: string[] }>("interview-questions", { ref, scholarship, profile });
export const interviewFeedback = (ref: string, scholarship: ScholarshipCtx | null, question: string, answer: string) =>
  coach<InterviewFeedback>("interview-feedback", { ref, scholarship, question, answer });
export const statementCheck = (ref: string, scholarship: ScholarshipCtx | null, text: string, prompt: string, words?: number) =>
  coach<StatementCheck>("statement-check", { ref, scholarship, text, prompt, words });
export const cvPolish = (ref: string, role: string, org: string, notes: string) => coach<{ bullets: string[] }>("cv-polish", { ref, role, org, notes });

export const COACH_ERRORS: Record<string, string> = {
  limit: "You’ve used today’s AI allowance. It resets tomorrow.",
  "signed-out": "Log in to use the AI coach.",
  off: "The AI coach is switched off right now.",
  busy: "The AI coach is busy. Try again in a minute.",
  offline: "You’re offline. Try again when you’re connected.",
  "too-short": "Write a bit more first.",
};
