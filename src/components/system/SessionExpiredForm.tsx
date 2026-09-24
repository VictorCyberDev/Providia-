"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { services } from "@/services";
import { lastAccount, SAMPLE_PASSWORD } from "@/services/demo/auth";
import { DEMO_MODE } from "@/lib/config";
import { getState, setState, uid } from "@/lib/store";

const FALLBACK = { email: "chidera.nwosu@example.com", name: "Chidera Nwosu" };

/** Only allow same-site relative paths as the return target. */
function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/app";
  return next;
}

function mask(email: string) {
  const [u = "", d = ""] = email.split("@");
  return `${u.slice(0, 1)}${"•".repeat(Math.max(3, Math.min(6, u.length - 1)))}@${d}`;
}

/** 17.5 — quick re-login: the account is remembered, so only the password is asked. */
export function SessionExpiredForm({ next }: { next?: string }) {
  const router = useRouter();
  const [who, setWho] = useState(FALLBACK);
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const last = lastAccount();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the remembered account once, client-only (localStorage)
    if (last) setWho(last);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pw) {
      setError("Enter your password to continue.");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await services.auth.passwordLogin(who.email, pw);
    setBusy(false);
    if (!res.ok) {
      if (res.reason === "google-only") {
        router.push(`/login?next=${encodeURIComponent(safeNext(next))}`);
        return;
      }
      setError(res.reason === "wrong" ? "That password didn’t match. Try again, or use another account below." : "We couldn’t find that account. Log in another way.");
      return;
    }
    const a = res.account;
    const current = getState().user;
    setState((s) => ({
      ...s,
      user:
        current && current.email === a.email
          ? current
          : { id: uid("u"), email: a.email, fullName: a.fullName, method: a.method, emailVerified: true, passwordHash: a.passwordHash, googleLinked: a.googleLinked, createdAt: a.createdAt, staySignedIn: a.staySignedIn },
    }));
    toast("Welcome back. Your draft is where you left it.");
    router.replace(safeNext(next));
  }

  return (
    <form onSubmit={submit} className="flex flex-1 flex-col gap-4" noValidate>
      <p className="text-[15px] text-ink-2">
        Logging in as <span className="font-semibold text-ink">{mask(who.email)}</span>
      </p>
      <input type="email" name="username" autoComplete="username" value={who.email} readOnly hidden />
      <TextField
        label="Password"
        type={show ? "text" : "password"}
        autoComplete="current-password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        error={error}
        hint={DEMO_MODE ? `Demo: the sample account’s password is ${SAMPLE_PASSWORD}` : undefined}
        trailing={
          <IconButton label={show ? "Hide password" : "Show password"} onClick={() => setShow((v) => !v)}>
            {show ? <EyeOff className="size-5" strokeWidth={1.8} /> : <Eye className="size-5" strokeWidth={1.8} />}
          </IconButton>
        }
      />
      <div className="min-h-6 flex-1 md:min-h-4 md:flex-none" aria-hidden />
      <div className="flex flex-col gap-1">
        <Button type="submit" block loading={busy}>
          Log in again
        </Button>
        <Button href={`/login?next=${encodeURIComponent(safeNext(next))}`} variant="text" block>
          Not you? Use another account
        </Button>
      </div>
    </form>
  );
}
