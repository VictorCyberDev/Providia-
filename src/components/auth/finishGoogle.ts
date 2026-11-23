"use client";
import type { User } from "@supabase/supabase-js";
import { safeNext, signInAccount } from "@/components/auth/session";
import { emptyDraft, getDraft, setDraft } from "@/components/auth/signupDraft";
import { needsGoogleCompletion } from "@/lib/auth/country-policy";
import { supabase } from "@/lib/supabase/client";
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
  // Legacy profiles are never forcibly gated because the new columns did not
  // exist when they registered. The launch boundary is fixed, not current time.
  const legacy = Date.parse(u.created_at) < Date.parse("2026-11-23T00:00:00Z");
  const { data: profile, error } = await sb.from("profiles")
    .select("country,country_confirmed_at,signup_terms_accepted_at")
    .eq("id", u.id).maybeSingle();
  if (error) return null; // fail closed on an unknown profile, don't guess success
  if (needsGoogleCompletion(profile, legacy)) {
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
