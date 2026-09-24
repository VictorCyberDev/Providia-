"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { haptic } from "@/lib/haptics";
import { services } from "@/services";
import type { AccountRecord } from "@/services/types";
import { SAMPLE_PASSWORD } from "@/services/demo/auth";
import { AuthPage, DemoHint } from "../AuthPage";
import { PasswordField } from "../Fields";
import { GoogleChooser } from "../Google";
import { safeNext, signInAccount } from "../session";
import { clearDraft } from "../signupDraft";

const since = (t: number) => new Date(t).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

/** 2.9 — Google email matches an email account: confirm the password once, show whose account, offer "Not me" (n10). */
export function LinkAccount() {
  const router = useRouter();
  const params = useSearchParams();
  const email = params.get("email") ?? "";
  const next = params.get("next");
  const [acc, setAcc] = useState<AccountRecord | null | undefined>(undefined);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [chooser, setChooser] = useState(false);

  useEffect(() => {
    let live = true;
    void services.auth.account(email).then((a) => live && setAcc(a));
    return () => {
      live = false;
    };
  }, [email]);

  useEffect(() => {
    if (acc === null) router.replace("/signup?chooser=1");
  }, [acc, router]);

  async function link() {
    if (!acc) return;
    if (!pw) {
      setErr("Enter your Providia password to link Google.");
      return;
    }
    setBusy(true);
    const r = await services.auth.passwordLogin(acc.email, pw);
    setBusy(false);
    if (!r.ok) {
      haptic("error");
      setErr("That password didn’t match. Try again, or use “Forgot password?” on the log-in screen.");
      return;
    }
    const linked = { ...r.account, googleLinked: true };
    await services.auth.saveAccount(linked);
    signInAccount(linked, { method: "google" });
    clearDraft();
    haptic("success");
    router.push(safeNext(next));
  }

  if (!acc) return null;
  const initials = acc.fullName
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <AuthPage
      back="/signup"
      title="We found your account"
      subtitle={
        <>
          You signed up with email as <b className="text-ink">{acc.email}</b>. Link Google so you can use either to log in.
        </>
      }
      footer={
        <>
          <Button block loading={busy} onClick={() => void link()} data-testid="link-google">
            Link Google and continue
          </Button>
          <Button variant="text" block onClick={() => setChooser(true)}>
            Not me — use a different account
          </Button>
        </>
      }
    >
      <div className="flex items-center gap-3.5 rounded-lg bg-surface p-4 shadow-1 md:shadow-[inset_0_0_0_1px_var(--pv-line)]">
        <span aria-hidden className="grid size-12 place-items-center rounded-full bg-accent-soft text-[17px] font-bold text-accent-soft-ink">
          {initials}
        </span>
        <span>
          <span className="block text-[17px] font-[650] text-ink">{acc.fullName}</span>
          <span className="block text-sm text-ink-3">Member since {since(acc.createdAt)}</span>
        </span>
      </div>
      <p className="text-[15px] leading-[21px] text-ink-2">For your safety, confirm your Providia password once. After that, Google login is one tap.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void link();
        }}
      >
        <PasswordField label="Providia password" autoComplete="current-password" value={pw} onChange={(v) => { setPw(v); setErr(null); }} error={err} />
      </form>
      {acc.sample && (
        <DemoHint>
          Sample account password: <b className="font-semibold">{SAMPLE_PASSWORD}</b>
        </DemoHint>
      )}
      <GoogleChooser open={chooser} onClose={() => setChooser(false)} next={next} />
    </AuthPage>
  );
}
