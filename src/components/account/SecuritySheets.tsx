"use client";
import { useState } from "react";
import { CheckCircle2, KeyRound, TriangleAlert } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { PasswordField } from "@/components/auth/Fields";
import { emailSchema, MIN_STRENGTH, passwordStrength } from "@/components/auth/validation";
import { services } from "@/services";
import { DEMO_EMAIL_CODE, DEMO_MODE } from "@/lib/config";
import { supabase } from "@/lib/supabase/client";
import { GOOGLE_ON } from "@/components/auth/Google";
import { actions, getState, hashPassword, setState } from "@/lib/store";
import { fmtDay } from "./format";
import { Note } from "./SubPage";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------- Add a password (18.4 pre-flight) ---------- */

function AddPasswordForm({ onDone, submitLabel = "Save password" }: { onDone: () => void; submitLabel?: string }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const u = getState().user;
  const personal = [u?.fullName ?? "", u?.email ?? ""];
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const s = passwordStrength(pw, personal);
    if (s.score < MIN_STRENGTH) {
      setErr(s.advice ?? "Try 3–4 random words. Longer beats complicated.");
      return;
    }
    setBusy(true);
    const hash = await hashPassword(pw);
    setState((st) => ({ ...st, user: st.user ? { ...st.user, passwordHash: hash } : st.user }));
    setBusy(false);
    toast("Password saved. You can log in with it now.");
    onDone();
  };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <PasswordField value={pw} onChange={(v) => { setPw(v); setErr(null); }} label="New password" meter personal={personal} error={err} autoComplete="new-password" data-autofocus />
      <Button type="submit" block loading={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}

export function AddPasswordSheet({ open, onClose, hasPassword }: { open: boolean; onClose: () => void; hasPassword: boolean }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={hasPassword ? "Change password" : "Add a password"}
      description={hasPassword ? "Other devices stay signed in. Use Log out everywhere else if you’re worried." : "Passwords are how you log in day to day. Email codes are only for new devices and resets."}
    >
      {open && <AddPasswordForm onDone={onClose} />}
    </Sheet>
  );
}

/* ---------- Change email (18.3) ---------- */

export function ChangeEmailSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Change your email" description="We’ll send a code to the new address. Your old address gets a notice, in case this wasn’t you.">
      {open && <ChangeEmailFlow onDone={onClose} />}
    </Sheet>
  );
}

function ChangeEmailFlow({ onDone }: { onDone: () => void }) {
  const u = getState().user;
  const [step, setStep] = useState<"form" | "code" | "done">("form");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<{ email?: string; pw?: string; code?: string }>({});
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const noPassword = !u?.passwordHash;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) next.email = parsed.error.issues[0]?.message ?? "Check the email.";
    else if (parsed.data.toLowerCase() === u?.email.toLowerCase()) next.email = "That’s already your email.";
    if (!pw) next.pw = "Enter your password to confirm it’s you.";
    else if (u?.passwordHash && (await hashPassword(pw)) !== u.passwordHash) next.pw = "That password didn’t match. Try again, or reset it from the login screen.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    const sb = supabase();
    if (sb) {
      // Supabase sends a 6-digit code to the new address (and a notice to the old one).
      const { error } = await sb.auth.updateUser({ email: email.trim().toLowerCase() });
      setBusy(false);
      if (error) {
        setErrors({ email: /rate|seconds/i.test(error.message) ? "We can’t send another code yet. Try again in a minute." : "We couldn’t start the change. Try again shortly." });
        return;
      }
    } else {
      const [quota] = await Promise.all([services.email.quota(), wait(700)]);
      setBusy(false);
      if (quota === "capped") {
        setErrors({ email: "We can’t send codes for a few minutes. Your email hasn’t changed. Try again shortly." });
        return;
      }
    }
    setStep("code");
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await wait(500);
    setBusy(false);
    const tries = attempts + 1;
    setAttempts(tries);
    const sb = supabase();
    const ok = sb ? !(await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email_change" })).error : code.trim() === DEMO_EMAIL_CODE;
    if (!ok) {
      setErrors({ code: tries >= 5 ? "Too many tries. Ask for a new code in a few minutes." : "That code didn’t match. Check the latest email and try again." });
      return;
    }
    const old = u?.email ?? "";
    setState((s) => ({ ...s, user: s.user ? { ...s.user, email: email.trim(), emailVerified: true } : s.user }));
    actions.notify({ kind: "security", title: "Your email was changed", body: `We sent a notice to ${old}, in case this wasn’t you.`, href: "/app/me/security" });
    setStep("done");
  };

  if (step === "done") {
    return (
      <div className="space-y-4 py-2 text-center">
        <CheckCircle2 aria-hidden className="mx-auto size-12 text-accent" strokeWidth={1.6} />
        <p className="text-[17px] font-semibold text-ink">Email updated</p>
        <p className="text-[15px] leading-6 text-ink-3">
          Codes and alerts now go to <strong className="font-semibold text-ink-2">{email.trim()}</strong>. Your old address got a notice.
        </p>
        <Button block onClick={onDone}>
          Done
        </Button>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form onSubmit={verify} className="space-y-4" noValidate>
        <p className="text-[15px] leading-6 text-ink-2">
          Enter the 6-digit code we sent to <strong className="font-semibold text-ink">{email.trim()}</strong>.
        </p>
        <TextField
          label="Code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, ""));
            setErrors({});
          }}
          error={errors.code}
          className="tabular tracking-[0.3em]"
          hint={DEMO_MODE ? `Demo: the code is ${DEMO_EMAIL_CODE}.` : undefined}
          data-autofocus
        />
        <Button type="submit" block loading={busy} disabled={code.length !== 6}>
          Confirm new email
        </Button>
        <Button type="button" block variant="text" onClick={() => setStep("form")}>
          Use a different email
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={send} className="space-y-4" noValidate>
      <TextField label="Current email" value={u?.email ?? ""} readOnly />
      <TextField
        label="New email"
        type="email"
        inputMode="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
        data-autofocus
      />
      <PasswordField
        label="Password"
        value={pw}
        onChange={setPw}
        autoComplete="current-password"
        error={errors.pw}
        hint={noPassword && DEMO_MODE ? "Demo: the sample account has no password yet, so any password works here." : undefined}
      />
      <Button type="submit" block loading={busy}>
        Send code to new email
      </Button>
    </form>
  );
}

/* ---------- Connected accounts (18.4) ---------- */

export function GoogleSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Google" description="Log in with one tap using your Google account.">
      {open && <GoogleFlow onDone={onClose} />}
    </Sheet>
  );
}

function GoogleFlow({ onDone }: { onDone: () => void }) {
  const [u, setU] = useState(() => getState().user);
  const [step, setStep] = useState<"overview" | "password" | "confirm">("overview");
  const country = getState().profile.country;
  if (!u) return null;
  const refresh = () => setU(getState().user);

  if (step === "password") {
    return (
      <div className="space-y-4">
        <p className="text-[15px] leading-6 text-ink-2">Add a password first. After that you can unlink Google and still log in with {u.email}.</p>
        <AddPasswordForm
          submitLabel="Save password"
          onDone={() => {
            refresh();
            setStep("overview");
          }}
        />
      </div>
    );
  }

  if (step === "confirm") {
    return (
      <div className="space-y-4">
        <p className="text-[15px] leading-6 text-ink-2">
          You’ll log in with <strong className="font-semibold text-ink">{u.email}</strong> and your password. You can link Google again anytime.
        </p>
        <Button
          block
          variant="danger"
          onClick={() => {
            setState((s) => ({ ...s, user: s.user ? { ...s.user, googleLinked: false, method: "email" } : s.user }));
            toast("Google unlinked");
            onDone();
          }}
        >
          Unlink Google
        </Button>
        <Button block variant="text" onClick={() => setStep("overview")}>
          Keep it linked
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3.5 rounded-md bg-surface-2 p-3.5">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-surface text-[17px] font-bold text-ink shadow-1">
          G
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">{u.googleLinked ? "Linked" : "Not linked"}</p>
          <p className="truncate text-[13px] text-ink-3">{u.googleLinked ? `${u.email} · linked ${fmtDay(u.createdAt, country)}` : "Link to log in without a password"}</p>
        </div>
      </div>
      {u.googleLinked ? (
        u.passwordHash ? (
          <Button block variant="secondary" onClick={() => setStep("confirm")}>
            Unlink
          </Button>
        ) : (
          <>
            <Note tone="warning" icon={<TriangleAlert className="text-warning" />}>
              Add a password before unlinking Google, or you won’t be able to log in.
            </Note>
            <Button block icon={<KeyRound />} onClick={() => setStep("password")}>
              Add a password
            </Button>
            <Button block variant="text" disabled>
              Unlink
            </Button>
          </>
        )
      ) : (
        <Button
          block
          onClick={() => {
            const sb = supabase();
            if (!GOOGLE_ON || !sb) {
              toast("Google sign-in is coming soon. You can keep using your password.", { tone: "info" });
              onDone();
              return;
            }
            // Hands over to Google, then comes back here with Google linked to this account.
            void sb.auth.linkIdentity({ provider: "google", options: { redirectTo: `${window.location.origin}/app/me/security` } });
          }}
        >
          Link Google
        </Button>
      )}
    </div>
  );
}
