"use client";
import { authHeader } from "@/lib/supabase/client";

/** Authenticated JSON call to the mastery API. Returns the status so callers can show specific, honest messages. */
export async function masteryCall<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ ok: boolean; status: number; data: T | null }> {
  const headers: Record<string, string> = { ...(await authHeader()) };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(path, { method: init.method ?? (init.body !== undefined ? "POST" : "GET"), headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined, cache: "no-store" }).catch(() => null);
  if (!res) return { ok: false, status: 0, data: null };
  const data = (await res.json().catch(() => null)) as T | null;
  return { ok: res.ok, status: res.status, data };
}

export const statusText = (status: number, data: unknown): string => {
  const d = data as { message?: string } | null;
  if (status === 401) return "Sign in to continue.";
  if (status === 503) return "This needs an account and is not available offline.";
  if (status === 0) return "Could not reach Providia. Check your connection and try again.";
  if (status === 429) return d?.message ?? "Too many attempts. Try again later.";
  return d?.message ?? "Something went wrong. Nothing was lost; try again.";
};

export interface SubmissionViewData {
  id: string;
  taskKind: "project" | "simulation" | "course_project" | "course_simulation";
  taskId: string;
  title: string;
  revisionNo: number;
  submittedAt: string;
  status: "accepted" | "needs_revision" | "pending_review" | "rejected" | "evaluating";
  authority: "rubric" | "reviewer" | null;
  score: number | null;
  reasons: string[];
  checks: Array<{ id: string; label: string; required: boolean; independent: boolean; passed: boolean; detail: string }>;
  judged: Array<{ id: string; label: string; descriptor: string; score: number | null; feedback: string | null }>;
  reviewerNote: string | null;
  humanReviewRequested: boolean;
  canResubmit: boolean;
  canRequestReview: boolean;
  links: string[];
  hasFile: boolean;
  notProven: string[];
}
