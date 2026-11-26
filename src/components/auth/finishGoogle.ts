"use client";
import type { User } from "@supabase/supabase-js";
import { safeNext, signInAccount } from "@/components/auth/session";
import { emptyDraft, getDraft, setDraft } from "@/components/auth/signupDraft";

import { supabase, authHeader } from "@/lib/supabase/client";
import { services } from "@/services";
import { rememberAccount } from "@/services/supabase/auth";

/**
 * Both GIS signInWithIdToken and redirect OAuth land here.
 * A new Supabase auth.users row is NOT a completed Providia signup. New and
 * interrupted accounts finish the same explicit country + terms screen.
 */
export async function finishGoogleSignIn(u: User, next: string | null): Promise<string | null> {
  const sb = supabase();
  if (!sb || !u.email) return null;
  const email = u.email.trim().toLowerCase();
  const googleName = String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? "");
  // Server authority is a protected migration-time legacy snapshot and
  // service-only completion ledger, NOT a date or client-writeable profile bit.
  const headers = await authHeader();
  if (!headers.Authorization) return null;
  const response = await fetch("/api/profile/signup-status", {
    headers, credentials: "same-origin", cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return null; // never fail open when status service is down
  const status = await response.json().catch(() => null) as { requiresCompletion?: boolean } | null;
  if (!status || typeof status.requiresCompletion !== "boolean") return null;
  if (status.requiresCompletion) {
    const existing = getDraft();
    setDraft({
      ...emptyDraft,
      ...(existing.method === "google" ? existing : {}),
      method: "google",
      country: existing.country,
      countrySource: existing.countrySource,
      fullName: googleName,
      email,
      googleVerified: true,
      terms: existing.method === "google" ? existing.terms : false,
      passwordHash: null,
    });
    return "/signup/google";
  }
  const rec = await services.auth.account(email);
  if (!rec) return null;
  signInAccount({ ...rec, fullName: rec.fullName || googleName, googleLinked: true }, { method: "google" });
  rememberAccount(email, rec.fullName || googleName);
  return safeNext(next);
}
