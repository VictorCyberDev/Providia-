"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { haptic } from "@/lib/haptics";
import { hashPassword, setState } from "@/lib/store";
import { services } from "@/services";
import { AuthPage } from "../AuthPage";
import { CodeVerify } from "../CodeVerify";
import { EmailField, PasswordField } from "../Fields";
import { safeNext, signInAccount } from "../session";
import { emailSchema, MIN_STRENGTH, passwordStrength } from "../validation";

/** 4.4 — forgot password: email code → new password (+ log out of other devices). */
export function Forgot() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const [email, setEmail] = useState((params.get("email") ?? "").toLowerCase());
  const [step, setStep] = useState<"email" | "code" | "new">(params.get("email") ? "code" : "email");
  const [err, setErr] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [others, setOthers] = useState(true);
  const [busy, setBusy] = useState(false);

  async function toCode() {
    const p = emailSchema.safeParse(email);
    if (!p.success) {
      setErr(p.error.issues[0]?.message ?? "Check your email.");
      return;
    }
    setBusy(true);
    const method = await services.auth.lookup(p.data);
    setBusy(false);
    if (method === "none") {
      setErr("We couldn’t find an account for that email. Check for a typo.");
      return;
    }
    if (method === "google") {
      setErr("This account signs in with Google, so there’s no password to reset. Go back and continue with Google.");
      return;
    }
    setEmail(p.data.toLowerCase());
    setStep("code");
  }

  async function save() {
    const rec = await services.auth.account(email);
    if (!rec) return;
    const s = passwordStrength(pw, [rec.fullName, email.split("@")[0] ?? ""]);
    if (s.score < MIN_STRENGTH) {
      setErr(s.advice ?? "Try a longer password.");
      haptic("error");
      return;
    }
    setBusy(true);
    const hash = await hashPassword(pw);
    if (hash === rec.passwordHash) {
      setBusy(false);
      setErr("That’s your current password. Choose something you haven’t used before.");
      return;
    }
    const updated = { ...rec, passwordHash: hash };
    await services.auth.saveAccount(updated);
    signInAccount(updated);
    if (others) {
      setState((x) => ({ ...x, security: { ...x.security, devices: x.security.devices.filter((d) => d.current) } }));
    }
    haptic("success");
    toast(others ? "Password saved. Other devices are logged out." : "Password saved.");
    router.push(safeNext(next));
  }

  if (step === "email")
    return (
      <AuthPage
        back="/login"
        title="Reset your password"
        subtitle="We’ll email you a code. Then you can choose a new password."
        footer={
          <Button block loading={busy} onClick={() => void toCode()}>
            Send me a code
          </Button>
        }
      >
        <EmailField value={email} onChange={(v) => { setEmail(v); setErr(null); }} error={err} onEnter={() => void toCode()} autoFocus />
      </AuthPage>
    );

  if (step === "code")
    return (
      <CodeVerify
        email={email}
        name=""
        purpose="reset"
        primary="verify"
        back={`/login/password?email=${encodeURIComponent(email)}`}
        editHref="/login/forgot"
        title="Check your email"
        next={next}
        onVerified={() => {
          setErr(null);
          setStep("new");
        }}
      />
    );

  return (
    <AuthPage
      back={false}
      title="Set a new password"
      subtitle="Code confirmed. Choose something you haven’t used before."
      footer={
        <Button block loading={busy} onClick={() => void save()} data-testid="save-password">
          Save and log in
        </Button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <PasswordField label="New password" value={pw} onChange={(v) => { setPw(v); setErr(null); }} meter personal={[email.split("@")[0] ?? ""]} error={err} autoFocus />
      </form>
      <div className="overflow-hidden rounded-lg bg-surface shadow-1 md:shadow-[inset_0_0_0_1px_var(--pv-line)]">
        <Switch label="Log out of all other devices" description="Recommended if you think someone else knows your old password." checked={others} onChange={setOthers} />
      </div>
    </AuthPage>
  );
}
