"use client";
import { supabase } from "@/lib/supabase/client";

/** Client for /api/ai/assist. Returns null when AI isn't available (signed out, limit, offline). */
export async function aiAssist(task: "followup" | "tidy", input: { question: string; answer: string; context: "letter" | "statement" }): Promise<{ followup: string | null; text: string } | null> {
  const sb = supabase();
  const { data } = sb ? await sb.auth.getSession() : { data: { session: null } };
  const token = data.session?.access_token;
  if (!token) return null;
  const res = await fetch("/api/ai/assist", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ task, ...input }) }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as { followup: string | null; text: string } | null;
}
