"use client";
import type { User } from "@supabase/supabase-js";
import { safeNext, signInAccount } from "@/components/auth/session";
import { getDraft, setDraft } from "@/components/auth/signupDraft";
import { supabase } from "@/lib/supabase/client";
import { services } from "@/services";

/**
 * After Google sign-in (button on providia.app or the redirect flow): create the account on first use
 * (credited to whoever invited them) or sign the existing account in. Returns where to go, or null.
 */
export async function finishGoogleSignIn(u: User, next: string | null): Promise<string | null> {
  const sb = supabase();
  if (!sb || !u.email) return null;
  const email = u.email.toLowerCase();
  const googleName = String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? "");
  // Supabase sets last_sign_in_at when it creates the account, so a new account has both a moment apart.
  const created = Date.parse(u.created_at);
  const isNew = !!u.last_sign_in_at && Math.abs(Date.parse(u.last_sign_in_at) - created) < 60_000 && Date.now() - created < 60 * 60_000;

  if (isNew) {
    const d = getDraft();
    // A new Google identity is not a completed Providia account. Send it through the same
    // country, phone, level and Terms confirmation screen as every other signup.
    setDraft({
      ...d,
      method: "google",
      email,
      fullName: d.fullName || googleName,
      terms: false,
      googleVerified: true,
      passwordHash: null,
    });
    return "/signup/google";
  }
  const rec = await services.auth.account(email);
  if (!rec) return null;
  signInAccount({ ...rec, fullName: rec.fullName || googleName, googleLinked: true }, { method: "google" });
  return safeNext(next);
}
