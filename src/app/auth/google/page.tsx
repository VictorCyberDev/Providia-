"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import { completeSignup, safeNext, signInAccount } from "@/components/auth/session";
import { clearDraft, emptyDraft, getDraft } from "@/components/auth/signupDraft";
import { getState } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { services } from "@/services";
import { rememberAccount } from "@/services/supabase/auth";

/**
 * Where Google sends people back. Supabase swaps the ?code= for a session; then a new account is created on
 * this device (and credited to whoever invited them), or an existing one is signed in.
 */
export default function GoogleReturnPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const sb = supabase();
      const { data } = sb ? await sb.auth.getSession() : { data: { session: null } };
      const u = data.session?.user;
      if (cancelled) return;
      if (!sb || !u?.email) {
        setFailed(true);
        return;
      }
      const email = u.email.toLowerCase();
      const googleName = String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? "");
      const next = new URL(window.location.href).searchParams.get("next");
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
        router.replace("/onboarding");
        return;
      }
      const rec = await services.auth.account(email);
      if (cancelled) return;
      if (!rec) {
        setFailed(true);
        return;
      }
      signInAccount({ ...rec, fullName: rec.fullName || googleName, googleLinked: true }, { method: "google" });
      router.replace(safeNext(next));
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="grid min-h-[100dvh] place-items-center bg-bg px-4">
      {failed ? (
        <StateView
          icon={<TriangleAlert />}
          title="Google sign-in didn’t finish"
          body="Try again, or log in with your email instead."
          action={<Button href="/login">Back to log in</Button>}
        />
      ) : (
        <p className="flex items-center gap-2 text-[15px] text-ink-3" role="status">
          <Loader2 aria-hidden className="size-5 animate-spin" /> Signing you in with Google…
        </p>
      )}
    </main>
  );
}
