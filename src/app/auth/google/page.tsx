"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { StateView } from "@/components/ui/States";
import { supabase } from "@/lib/supabase/client";
import { finishGoogleSignIn } from "@/components/auth/finishGoogle";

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
      const to = await finishGoogleSignIn(u, new URL(window.location.href).searchParams.get("next"));
      if (cancelled) return;
      if (!to) {
        setFailed(true);
        return;
      }
      router.replace(to);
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
