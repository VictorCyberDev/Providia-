"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Fingerprint, Loader2, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { haptic } from "@/lib/haptics";
import { getState, useStore, type State } from "@/lib/store";
import { services } from "@/services";
import { lastAccount } from "@/services/demo/auth";
import { AuthPage, OrDivider } from "../AuthPage";
import { EmailField } from "../Fields";
import { GoogleButton, GoogleChooser, GoogleG } from "../Google";
import { safeNext, signInAccount } from "../session";
import { setDraft } from "../signupDraft";
import { emailSchema, firstName } from "../validation";

const selPasskey = (s: State) => s.security.passkey;

/** 4.1 email-first + Google, 4.5 passkey unlock. Phone numbers can't be used to log in. */
export function Login() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const passkeyOn = useStore(selPasskey);
  const [last] = useState(lastAccount);
  const [usePassword, setUsePassword] = useState(false);
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [googleOnly, setGoogleOnly] = useState<{ email: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [chooser, setChooser] = useState(false);

  // Already signed in → straight through.
  useEffect(() => {
    if (getState().user) router.replace(safeNext(next));
  }, [next, router]);

  const showPasskey = !usePassword && (params.get("passkey") === "1" || (passkeyOn && !!last));

  async function submit() {
    const p = emailSchema.safeParse(email);
    if (!p.success) {
      setErr(p.error.issues[0]?.message ?? "Check your email.");
      haptic("error");
      return;
    }
    setBusy(true);
    const e = p.data.toLowerCase();
    const method = await services.auth.lookup(e);
    setBusy(false);
    if (method === "none") {
      setNotFound(true);
      haptic("warning");
    } else if (method === "google") {
      const rec = await services.auth.account(e);
      setGoogleOnly({ email: e, name: rec?.fullName ?? "" });
    } else router.push(`/login/password?email=${encodeURIComponent(e)}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  }

  async function oneTapGoogle() {
    if (!googleOnly) return;
    setBusy(true);
    await services.auth.signInWithGoogle({ email: googleOnly.email, name: googleOnly.name });
    const rec = await services.auth.account(googleOnly.email);
    if (rec) signInAccount(rec, { method: "google" });
    haptic("success");
    router.push(safeNext(next));
  }

  async function unlock() {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 1100));
    const rec = last ? await services.auth.account(last.email) : await services.auth.account("chidera.nwosu@example.com");
    if (rec) {
      signInAccount(rec);
      haptic("success");
      router.push(safeNext(next));
    } else {
      setBusy(false);
      setUsePassword(true);
    }
  }

  if (showPasskey) {
    const name = firstName(last?.name ?? "Chidera");
    return (
      <AuthPage
        back="/"
        center
        footer={
          <>
            <Button block loading={busy} icon={<Fingerprint strokeWidth={1.8} />} onClick={() => void unlock()} data-testid="passkey-unlock">
              Unlock with passkey
            </Button>
            <Button variant="text" block onClick={() => setUsePassword(true)}>
              Use password instead
            </Button>
          </>
        }
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-8">
          <span className="grid size-24 place-items-center rounded-full bg-accent-soft text-accent">
            {busy ? <Loader2 aria-hidden className="size-11 animate-spin" strokeWidth={1.6} /> : <Fingerprint aria-hidden className="size-12" strokeWidth={1.4} />}
          </span>
          <div className="space-y-2.5">
            <h1 className="text-[30px] font-[720] leading-[35px] tracking-[-0.03em] text-ink">Welcome back, {name}</h1>
            <p className="text-base leading-[23px] text-ink-3">Unlock with your fingerprint or face.</p>
            <p className="text-[13px] text-ink-3">Simulated in the demo build. Nothing is read from your device.</p>
          </div>
        </div>
      </AuthPage>
    );
  }

  if (googleOnly)
    return (
      <AuthPage
        back={() => setGoogleOnly(null)}
        title="This account uses Google"
        subtitle={
          <>
            <b className="text-ink">{googleOnly.email}</b> signs in with Google. One tap and you’re in.
          </>
        }
        footer={
          <>
            <Button variant="secondary" block loading={busy} icon={<GoogleG />} onClick={() => void oneTapGoogle()} data-testid="google-one-tap">
              Continue as {firstName(googleOnly.name) || "you"}
            </Button>
            <Button variant="text" block onClick={() => setGoogleOnly(null)}>
              Use a different email
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-3">Simulated Google sign-in — no Google account is contacted in the demo build.</p>
      </AuthPage>
    );

  return (
    <AuthPage
      back="/"
      mark
      title="Welcome back"
      footer={
        <>
          <Button block loading={busy} onClick={() => void submit()} data-testid="login-continue">
            Continue
          </Button>
          <p className="mt-1 text-center text-[13px] leading-[18px] text-ink-3">
            New to Providia?{" "}
            <Link href="/signup" className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
              Create an account
            </Link>
          </p>
          <p className="text-center text-[13px] leading-[18px]">
            <Link href="/demo?seed=chidera&go=/app" className="text-ink-3 underline underline-offset-2 hover:text-ink">
              Demo: explore as Chidera (sample)
            </Link>
          </p>
        </>
      }
    >
      <GoogleButton onClick={() => setChooser(true)} />
      <OrDivider />
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <EmailField
          value={email}
          onChange={(v) => {
            setEmail(v);
            setErr(null);
            setNotFound(false);
          }}
          error={err}
          onEnter={() => void submit()}
        />
        <p className="flex items-center gap-2 text-[13px] leading-[18px] text-ink-3">
          <PhoneOff aria-hidden className="size-4 shrink-0" strokeWidth={1.8} /> Your phone number can’t be used to log in.
        </p>
      </form>
      {notFound && (
        <div role="alert" className="rounded-md bg-info-soft px-4 py-3 text-[15px] leading-[21px] text-ink-2">
          We couldn’t find an account for <b className="text-ink">{email.trim()}</b>. Check for a typo, or{" "}
          <Link
            href="/signup/email"
            onClick={() => setDraft({ method: "email", email: email.trim().toLowerCase() })}
            className="font-semibold text-accent-soft-ink underline underline-offset-2"
          >
            create an account
          </Link>
          .
        </div>
      )}
      <GoogleChooser open={chooser} onClose={() => setChooser(false)} next={next} />
    </AuthPage>
  );
}
