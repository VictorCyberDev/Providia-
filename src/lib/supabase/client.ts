"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client (publishable key; row-level security protects every table).
 * Returns null when the project isn't configured, so the app keeps working device-only.
 */
let client: SupabaseClient | null | undefined;

export function supabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  client = url && key ? createBrowserClient(url, key) : null;
  return client;
}

/** Bearer header for our own API routes, or {} when signed out. */
export async function authHeader(): Promise<Record<string, string>> {
  const { data } = (await supabase()?.auth.getSession()) ?? { data: { session: null } };
  return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
}

/** Referral tracker from the server: confirmed count and stage 0–5. The goal itself never leaves the database. */
export async function fetchReferralProgress(): Promise<{ confirmed: number; stage: number; rewarded: boolean } | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data: session } = await sb.auth.getSession();
  if (!session.session) return null;
  const { data, error } = await sb.rpc("my_referral_progress");
  return error ? null : (data as { confirmed: number; stage: number; rewarded: boolean });
}

/** Send a message to the Providia team (support, privacy complaint, report). Returns false if it couldn't be sent. */
export async function sendToInbox(kind: "support" | "privacy-complaint" | "scam-report" | "listing-report", body: string, extra: { reference?: string; email?: string } = {}): Promise<boolean> {
  const sb = supabase();
  if (!sb) return false;
  const { error } = await sb.from("inbox").insert({ kind, body: body.slice(0, 5000), reference: extra.reference ?? null, email: extra.email ?? null });
  return !error;
}
