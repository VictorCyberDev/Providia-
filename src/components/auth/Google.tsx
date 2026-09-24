"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FlaskConical, Loader2, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/Field";
import { haptic } from "@/lib/haptics";
import { services } from "@/services";
import { safeNext, signInAccount } from "./session";
import { setDraft } from "./signupDraft";
import { emailSchema, nameSchema } from "./validation";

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

const DEMO_ACCOUNTS = [
  { name: "Chidera Nwosu", email: "chidera.nwosu@example.com", note: "Has a Providia account (email)" },
  { name: "Ada Okafor", email: "ada.okafor@example.com", note: "Has a Providia account (Google)" },
  { name: "Tolu Adeyemi", email: "tolu.adeyemi@example.com", note: "New to Providia" },
];

const initials = (n: string) =>
  n
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/**
 * Simulated Google account chooser. No OAuth happens in the demo build.
 * Existing email account → link (2.9); existing Google account → log in; new → Finish your profile (2.7).
 */
export function GoogleChooser({ open, onClose, next }: { open: boolean; onClose: () => void; next?: string | null }) {
  const router = useRouter();
  const [mode, setMode] = useState<"list" | "other" | "connecting">("list");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [errs, setErrs] = useState<{ name?: string; email?: string }>({});

  const close = () => {
    if (mode === "connecting") return;
    setMode("list");
    onClose();
  };

  async function choose(acc: { name: string; email: string }) {
    haptic("tap");
    setMode("connecting");
    const g = await services.auth.signInWithGoogle(acc);
    const rec = await services.auth.account(g.email);
    if (rec && rec.method === "email" && !rec.googleLinked) {
      setDraft({ method: "google", fullName: g.name, email: g.email, googleVerified: true });
      router.push(`/signup/link?email=${encodeURIComponent(g.email)}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
      return;
    }
    if (rec) {
      signInAccount({ ...rec, googleLinked: true }, { method: "google" });
      haptic("success");
      router.push(safeNext(next));
      return;
    }
    setDraft({ method: "google", fullName: g.name, email: g.email, googleVerified: true, passwordHash: null });
    router.push("/signup/google");
  }

  function submitOther() {
    const n = nameSchema.safeParse(name);
    const e = emailSchema.safeParse(email);
    const next = { name: n.success ? undefined : n.error.issues[0]?.message, email: e.success ? undefined : e.error.issues[0]?.message };
    setErrs(next);
    if (n.success && e.success) void choose({ name: n.data, email: e.data.toLowerCase() });
  }

  return (
    <Sheet open={open} onClose={close} title={mode === "connecting" ? "Connecting…" : "Choose an account"} hideTitle={mode === "connecting"} dismissible={mode !== "connecting"} size="sm">
      {mode === "connecting" ? (
        <div role="status" className="flex flex-col items-center gap-4 py-10 text-center">
          <span className="relative grid size-16 place-items-center rounded-full bg-surface-2">
            <GoogleG className="size-7" />
            <Loader2 aria-hidden className="absolute -inset-1 size-[72px] animate-spin text-accent" strokeWidth={1.2} />
          </span>
          <div className="space-y-1.5">
            <p className="text-[17px] font-[650] text-ink">Connecting to your Google account…</p>
            <p className="text-[15px] leading-[21px] text-ink-3">Google shares your name and verified email. Nothing else.</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="-mt-1 flex items-center gap-2 text-[15px] text-ink-3">
            <GoogleG className="size-4" /> to continue to Providia
          </p>
          <p className="flex items-start gap-2 rounded-sm bg-gold-soft px-3 py-2.5 text-[13px] leading-[18px] text-gold">
            <FlaskConical aria-hidden className="mt-px size-4 shrink-0" strokeWidth={1.8} />
            <span>
              <b className="font-semibold">Simulated</b> — demo build, no Google sign-in happens. Pick a sample account.
            </span>
          </p>
          {mode === "list" ? (
            <ul className="-mx-2 flex flex-col">
              {DEMO_ACCOUNTS.map((a) => (
                <li key={a.email}>
                  <button type="button" onClick={() => void choose(a)} className="flex min-h-16 w-full items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-surface-2 active:bg-surface-3">
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-3 text-sm font-semibold text-ink-2">
                      {initials(a.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-ink">{a.name}</span>
                      <span className="block truncate text-[13px] text-ink-3">{a.email}</span>
                    </span>
                    <span className="hidden text-right text-[12px] leading-4 text-ink-3 sm:block">{a.note}</span>
                  </button>
                </li>
              ))}
              <li className="hairline-t mt-1 pt-1">
                <button type="button" onClick={() => setMode("other")} className="flex min-h-14 w-full items-center gap-3 rounded-md px-2 text-left hover:bg-surface-2">
                  <span aria-hidden className="grid size-10 place-items-center rounded-full text-ink-2">
                    <UserRoundPlus className="size-5" strokeWidth={1.8} />
                  </span>
                  <span className="text-[15px] font-semibold text-ink">Use another account</span>
                </button>
              </li>
            </ul>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submitOther();
              }}
            >
              <TextField label="Name on the account" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} error={errs.name} data-autofocus />
              <TextField label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} error={errs.email} />
              <div className="flex gap-3">
                <Button type="button" variant="ghost" onClick={() => setMode("list")}>
                  Back
                </Button>
                <Button type="submit" block>
                  Continue
                </Button>
              </div>
            </form>
          )}
          <p className="text-center text-[12px] leading-4 text-ink-3">In the live app, Google shows this screen and Providia never sees your Google password.</p>
        </div>
      )}
    </Sheet>
  );
}

/** Neutral "Continue with Google" button, equal weight to the email option. */
export function GoogleButton({ onClick, label = "Continue with Google" }: { onClick: () => void; label?: string }) {
  return (
    <Button variant="secondary" block icon={<GoogleG />} onClick={onClick} data-testid="google-continue">
      {label}
    </Button>
  );
}
