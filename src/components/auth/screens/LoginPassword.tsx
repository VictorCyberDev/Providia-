"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { haptic } from "@/lib/haptics";
import { services } from "@/services";
import { SAMPLE_PASSWORD } from "@/services/demo/auth";
import { AuthPage, DemoHint } from "../AuthPage";
import { PasswordField } from "../Fields";
import { safeNext, signInAccount } from "../session";

const PENDING = "pv:login:pending";

/** Remember a password-checked login that still needs a new-device code (4.3). */
export function setPendingLogin(v: { email: string; stay: boolean } | null) {
  try {
    if (v) window.sessionStorage.setItem(PENDING, JSON.stringify(v));
    else window.sessionStorage.removeItem(PENDING);
  } catch {
    /* ignore */
  }
}
export function getPendingLogin(): { email: string; stay: boolean } | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING);
    return raw ? (JSON.parse(raw) as { email: string; stay: boolean }) : null;
  } catch {
    return null;
  }
}

/** 4.2 — password is the default login. Codes only for new devices and resets (n14). */
export function LoginPassword() {
  const router = useRouter();
  const params = useSearchParams();
  const email = (params.get("email") ?? "").toLowerCase();
  const next = params.get("next");
  const forceNewDevice = params.get("newdevice") === "1";
  const [pw, setPw] = useState("");
  const [stay, setStay] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [googleOnly, setGoogleOnly] = useState(false);
  const q = (extra = "") => `?email=${encodeURIComponent(email)}${next ? `&next=${encodeURIComponent(next)}` : ""}${extra}`;

  useEffect(() => {
    if (!email) router.replace("/login");
  }, [email, router]);

  async function submit() {
    if (!pw) {
      setErr("Enter your password.");
      haptic("error");
      return;
    }
    setBusy(true);
    const r = await services.auth.passwordLogin(email, pw);
    if (!r.ok) {
      setBusy(false);
      haptic("error");
      if (r.reason === "google-only") setGoogleOnly(true);
      else if (r.reason === "no-account") router.replace(`/login?email=${encodeURIComponent(email)}`);
      else setErr("That password didn’t match. Try again, or tap “Forgot password?”.");
      return;
    }
    // Last time "Stay signed in" was off (or the demo forces it) → treat this as a new device.
    if (forceNewDevice || !r.account.staySignedIn) {
      setPendingLogin({ email, stay });
      router.push(`/login/new-device${q()}`);
      return;
    }
    signInAccount(r.account, { staySignedIn: stay });
    haptic("success");
    router.push(safeNext(next));
  }

  if (!email) return null;

  return (
    <AuthPage
      back={`/login?email=${encodeURIComponent(email)}`}
      title="Enter your password"
      subtitle={
        <>
          <b className="font-semibold text-ink">{email}</b> ·{" "}
          <Link href={`/login?email=${encodeURIComponent(email)}`} className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
            Change
          </Link>
        </>
      }
      footer={
        <>
          <Button block loading={busy} onClick={() => void submit()} data-testid="login-submit">
            Log in
          </Button>
          <Button variant="text" block href={`/login/new-device${q("&mode=code")}`}>
            Email me a code instead
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <PasswordField
          autoComplete="current-password"
          value={pw}
          onChange={(v) => {
            setPw(v);
            setErr(null);
          }}
          error={err}
          autoFocus
        />
        <Link href={`/login/forgot${q()}`} className="self-end py-2 text-[15px] font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
          Forgot password?
        </Link>
      </form>
      {googleOnly && (
        <p role="alert" className="rounded-md bg-info-soft px-4 py-3 text-[15px] leading-[21px] text-ink-2">
          This account signs in with Google.{" "}
          <Link href={`/login?email=${encodeURIComponent(email)}`} className="font-semibold text-accent-soft-ink underline underline-offset-2">
            Continue with Google
          </Link>
        </p>
      )}
      <div className="overflow-hidden rounded-lg bg-surface shadow-1 md:shadow-[inset_0_0_0_1px_var(--pv-line)]">
        <Switch label="Stay signed in on this device" description="Fewer codes. Turn off on shared phones." checked={stay} onChange={setStay} />
      </div>
      {email === "chidera.nwosu@example.com" && (
        <DemoHint>
          Sample account password: <b className="font-semibold">{SAMPLE_PASSWORD}</b>
        </DemoHint>
      )}
    </AuthPage>
  );
}
