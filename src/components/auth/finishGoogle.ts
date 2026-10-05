"use client";
import type { User } from "@supabase/supabase-js";
import { completeSignup, safeNext, signInAccount } from "@/components/auth/session";
import { clearDraft, emptyDraft, getDraft } from "@/components/auth/signupDraft";
import { getState } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { services } from "@/services";
import { rememberAccount } from "@/services/supabase/auth";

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
    await completeSignup({ ...emptyDraft, ...d, method: "google", email, fullName: d.fullName || googleName, terms: true, googleVerified: true, passwordHash: null });
    clearDraft();
    const ref = getState().referral?.referredBy;
    if (ref) await sb.rpc("claim_referral", { p_code: ref });
    rememberAccount(email, d.fullName || googleName);
    return "/onboarding";
  }
  const rec = await services.auth.account(email);
  if (!rec) return null;
  signInAccount({ ...rec, fullName: rec.fullName || googleName, googleLinked: true }, { method: "google" });
  return safeNext(next);
}
