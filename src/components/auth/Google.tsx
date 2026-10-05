"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/Toast";
import { supabase } from "@/lib/supabase/client";
import { finishGoogleSignIn } from "./finishGoogle";
import { Button } from "@/components/ui/Button";
import { haptic } from "@/lib/haptics";
import { services } from "@/services";

/** Google's four-colour G — the only place brand colours appear (the button stays neutral). */
export function GoogleG({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden className={className}>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Google sign-in is on once its OAuth client is set up in Supabase (NEXT_PUBLIC_GOOGLE_AUTH=1). */
export const GOOGLE_ON = process.env.NEXT_PUBLIC_GOOGLE_AUTH === "1";

/** Opening the "chooser" hands over to Google's own account screen; Providia never sees the Google password. */
export function GoogleChooser({ open, onClose }: { open: boolean; onClose: () => void; next?: string | null }) {
  useEffect(() => {
    if (!open) return;
    if (!GOOGLE_ON) {
      onClose();
      return;
    }
    haptic("tap");
    void services.auth.signInWithGoogle({ email: "", name: "" });
  }, [open, onClose]);
  return null;
}

/** Neutral "Continue with Google" button, equal weight to the email option. */
export function GoogleButton({ onClick, label = "Continue with Google" }: { onClick: () => void; label?: string }) {
  if (!GOOGLE_ON) return null;
  // With the web client ID set, use Google's own button on providia.app (no hop through the auth server).
  if (CLIENT_ID) return <GoogleIdentityButton />;
  return (
    <Button variant="secondary" block icon={<GoogleG />} onClick={onClick} data-testid="google-continue">
      {label}
    </Button>
  );
}

/* ---------- Google's own button, on providia.app (Google's screen then names providia.app, not our auth server) ---------- */

type GisCredential = { credential: string };
type Gis = {
  accounts: {
    id: {
      initialize: (o: Record<string, unknown>) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
};
declare global {
  interface Window {
    google?: Gis;
  }
}

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
let gisScript: Promise<void> | null = null;
let rawNonce = "";
let onCredential: ((c: GisCredential) => void) | null = null;
let initialized = false;

function loadGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  gisScript ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisScript = null;
      reject(new Error("gis"));
    };
    document.head.appendChild(s);
  });
  return gisScript;
}

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** One Google set-up per page; the visible button's handler receives the result. */
async function initGis() {
  await loadGis();
  if (initialized || !window.google) return;
  rawNonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  window.google.accounts.id.initialize({
    client_id: CLIENT_ID,
    nonce: await sha256Hex(rawNonce),
    callback: (c: GisCredential) => onCredential?.(c),
    ux_mode: "popup",
    use_fedcm_for_button: true,
    itp_support: true,
    context: "use",
  });
  initialized = true;
}

function GoogleIdentityButton() {
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const handle = async ({ credential }: GisCredential) => {
      const sb = supabase();
      if (!sb) return;
      setBusy(true);
      haptic("tap");
      const { data, error } = await sb.auth.signInWithIdToken({ provider: "google", token: credential, nonce: rawNonce });
      const to = !error && data.user ? await finishGoogleSignIn(data.user, new URL(window.location.href).searchParams.get("next")) : null;
      if (!alive) return;
      if (!to) {
        setBusy(false);
        toast("Google sign-in didn’t finish. Try again, or use your email.", { tone: "error" });
        return;
      }
      router.replace(to);
    };
    onCredential = (c) => void handle(c);
    void initGis()
      .then(() => {
        if (!alive || !ref.current || !window.google) return;
        ref.current.innerHTML = "";
        window.google.accounts.id.renderButton(ref.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "center",
          width: Math.max(200, Math.min(400, Math.round(ref.current.getBoundingClientRect().width))),
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [router]);

  return (
    <div className="relative flex min-h-[44px] w-full justify-center" data-testid="google-continue">
      <div ref={ref} className="flex w-full justify-center" />
      {busy && (
        <span className="absolute inset-0 flex items-center justify-center gap-2 rounded-md bg-surface/90 text-[15px] text-ink-2" role="status">
          <Loader2 aria-hidden className="size-4 animate-spin" /> Signing you in…
        </span>
      )}
    </div>
  );
}
