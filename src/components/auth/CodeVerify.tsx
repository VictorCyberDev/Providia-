"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BellRing, ChevronDown, ClipboardPaste, Clock3, Hourglass, Loader2, MailWarning, ShieldAlert, TimerReset } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import { DEMO_EMAIL_CODE, DEMO_MODE } from "@/lib/config";
import { haptic } from "@/lib/haptics";
import { services } from "@/services";
import { demoAuthTools } from "@/services/demo/auth";
import { openedFromEmailLink, watchLinkSignIn } from "@/services/supabase/auth";
import type { CodePurpose, CodeState, SessionUser } from "@/services/types";
import { AuthPage, DemoHint, OrDivider } from "./AuthPage";
import { CodeEmailPreview } from "./CodeEmailPreview";
import { CodeInput, type CodeInputHandle } from "./CodeInput";
import { GOOGLE_ON, GoogleButton, GoogleChooser } from "./Google";
import { maskEmail } from "./validation";

type View = "sending" | "entry" | "slow" | "queued" | "capped" | "expired" | "paused" | "help" | "error";

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true }).replace(" ", " ");

function useNow(active = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/**
 * Email-code screen shared by sign-up (3.x), new device (4.3) and forgot password (4.4).
 * Handles every limit and email-quota state so no path dead-ends (n11, n13).
 */
export function CodeVerify({
  email,
  name,
  purpose,
  onVerified,
  editHref,
  back,
  title = "Check your email",
  intro,
  passwordHref,
  primary = "paste",
  next,
}: {
  email: string;
  name: string;
  purpose: CodePurpose;
  onVerified: (u: SessionUser) => void;
  editHref: string;
  back?: string | (() => void);
  title?: string;
  intro?: ReactNode;
  /** Offered when codes are capped (3B.2): log in with a password instead. */
  passwordHref?: string;
  primary?: "paste" | "verify";
  next?: string | null;
}) {
  const [view, setView] = useState<View>("sending");
  const [st, setSt] = useState<CodeState | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [dailyLimit, setDailyLimit] = useState(false);
  const [notify, setNotify] = useState(false);
  const [google, setGoogle] = useState(false);
  const [preview, setPreview] = useState(false);
  const boxes = useRef<CodeInputHandle>(null);
  const now = useNow();
  const masked = maskEmail(email);

  const request = useCallback(
    async (isResend: boolean) => {
      setBusy(true);
      const r = await services.auth.requestEmailCode(email, purpose);
      setBusy(false);
      setCode("");
      setErr(null);
      if (r.ok) {
        setSt(r.state);
        setDailyLimit(false);
        if (r.state.delivery === "slow") setView("slow");
        else if (r.state.delivery === "queued") setView("queued");
        else {
          setView("entry");
          if (isResend) toast("New code sent. Only the latest code works.", { tone: "info" });
          setTimeout(() => boxes.current?.focus(), 60);
        }
        return;
      }
      setRetryAt(r.retryAt);
      if (r.state) setSt(r.state);
      if (r.reason === "capped") setView("capped");
      else if (r.reason === "paused") setView("paused");
      else if (r.reason === "daily-limit") {
        setDailyLimit(true);
        setView("help");
      } else if (r.reason === "cooldown") {
        // A code is already on its way (e.g. the page was reloaded): keep using it.
        if (r.state && r.state.expiresAt > Date.now()) setView("entry");
        else setView("help");
      } else setView("error");
    },
    [email, purpose],
  );

  // Tapping the sign-in link in the email finishes this step too (same browser, this tab or another).
  const verifiedRef = useRef(false);
  useEffect(() => {
    if (!email) return;
    return watchLinkSignIn(email, (u) => {
      if (verifiedRef.current) return;
      verifiedRef.current = true;
      haptic("success");
      onVerified({ ...u, name: u.name || name });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email]);

  // First visit: reuse a live code for this email instead of burning quota on a reload.
  useEffect(() => {
    if (!email) return;
    if (openedFromEmailLink()) {
      // Opened from the email link: the session is being picked up, so don't send another email.
      const existing = services.auth.codeState(email);
      const t = setTimeout(() => {
        if (existing) setSt(existing);
        setView("entry");
      }, 0);
      return () => clearTimeout(t);
    }
    // Deferred so a StrictMode double-run cancels the first call instead of sending two codes.
    const existing = services.auth.codeState(email);
    const t = setTimeout(() => {
      if (existing?.pausedUntil) {
        setSt(existing);
        setRetryAt(existing.pausedUntil);
        setView("paused");
      } else if (existing && existing.purpose === purpose && existing.expiresAt > Date.now() && existing.delivery === "sent") {
        setSt(existing);
        setView("entry");
      } else void request(false);
    }, 0);
    return () => clearTimeout(t);
  }, [email, purpose, request]);

  // 3B.1: slow delivery resolves by itself (demo: ~6s).
  useEffect(() => {
    if (view !== "slow") return;
    const t = setTimeout(() => {
      setView("entry");
      toast("Your code arrived. Check your inbox.", { tone: "success" });
      setTimeout(() => boxes.current?.focus(), 60);
    }, 6000);
    return () => clearTimeout(t);
  }, [view]);

  // Live expiry.
  useEffect(() => {
    if (view === "entry" && st && st.expiresAt > 0 && st.expiresAt <= now) {
      const t = setTimeout(() => setView("expired"), 0);
      return () => clearTimeout(t);
    }
  }, [view, st, now]);

  async function verify(v: string) {
    if (v.length !== 6 || busy) return;
    setBusy(true);
    setErr(null);
    const r = await services.auth.verifyEmailCode(email, v);
    setBusy(false);
    if (r.ok) {
      if (verifiedRef.current) return;
      verifiedRef.current = true;
      haptic("success");
      onVerified({ ...r.user, name: r.user.name || name });
      return;
    }
    haptic("error");
    if (r.reason === "wrong") {
      setErr(`That code didn’t match. Check the digits and try again. ${r.triesLeft} ${r.triesLeft === 1 ? "try" : "tries"} left.`);
      setSt((s) => (s ? { ...s, triesLeft: r.triesLeft } : s));
    } else if (r.reason === "expired") setView("expired");
    else if (r.reason === "too-many") {
      setRetryAt(r.pausedUntil);
      setView("paused");
    } else void request(false);
  }

  async function paste() {
    try {
      if (!navigator.clipboard?.readText) throw new Error("no clipboard");
      const text = await navigator.clipboard.readText();
      const digits = (text.match(/\d/g) ?? []).join("");
      if (digits.length >= 6) {
        const v = digits.slice(0, 6);
        boxes.current?.fill(v);
        haptic("select");
        void verify(v);
      } else toast("No code on your clipboard yet. Copy the 6 digits from the email.", { tone: "info" });
    } catch {
      boxes.current?.focus();
      toast("Long-press the first box and tap Paste.", { tone: "info" });
    }
  }

  const canResend = !!st && now >= st.resendAt;
  const resendIn = st ? st.resendAt - now : 0;
  const googleFallback = (
    <>
      <GoogleButton label="Continue with Google instead" onClick={() => setGoogle(true)} />
      <GoogleChooser open={google} onClose={() => setGoogle(false)} next={next} />
    </>
  );

  /* ---------- Views ---------- */

  if (view === "sending")
    return (
      <AuthPage back={back} title={title} subtitle={<>Sending a 6-digit code to <b className="text-ink">{masked}</b>…</>}>
        <div role="status" className="flex items-center gap-2 text-[15px] text-ink-3">
          <Loader2 aria-hidden className="size-4 animate-spin text-accent" /> Sending your code…
        </div>
        <div aria-hidden className="grid grid-cols-6 gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton h-[62px] rounded-md" />
          ))}
        </div>
      </AuthPage>
    );

  if (view === "slow")
    return (
      <AuthPage
        icon={<StateIcon tone="info"><Hourglass /></StateIcon>} back={back} title="Your code is on its way" subtitle={<>Codes are taking longer than usual right now. It should reach <b className="text-ink">{masked}</b> within a few minutes.</>} footer={googleFallback}>
        <p role="status" aria-live="polite" className="flex items-center gap-2 rounded-md bg-surface px-4 py-3.5 text-[15px] text-ink-2 shadow-1">
          <Loader2 aria-hidden className="size-4 shrink-0 animate-spin text-accent" /> Sending… we’ll update this screen automatically.
        </p>
      </AuthPage>
    );

  if (view === "capped")
    return (
      <AuthPage
        icon={<StateIcon tone="warning"><Clock3 /></StateIcon>}
        back={back}
        title="We’re sending a lot of codes right now"
        subtitle={
          <>
            New email codes are paused until about <b className="text-ink">{retryAt ? clock(retryAt) : "later today"}</b>.{" "}
            {passwordHref ? "You don’t need one to get in." : "You can still get in with Google, or we’ll tell you when codes are back."}
          </>
        }
        footer={
          <>
            {passwordHref && (
              <Button block href={passwordHref}>
                Log in with your password
              </Button>
            )}
            <GoogleButton label="Continue with Google" onClick={() => setGoogle(true)} />
            <GoogleChooser open={google} onClose={() => setGoogle(false)} next={next} />
            {GOOGLE_ON && <OrDivider />}
            {notify ? (
              <p role="status" className="flex items-center justify-center gap-2 text-center text-[15px] font-semibold text-accent-soft-ink">
                <BellRing aria-hidden className="size-4" /> We’ll let you know here.
              </p>
            ) : (
              <Button
                variant="text"
                block
                onClick={() => {
                  setNotify(true);
                  toast("Done. We’ll send a push notification, not another email.", { tone: "success" });
                }}
              >
                {purpose === "signup" ? "Notify me when I can finish signing up" : "Notify me when I can log in"}
              </Button>
            )}
            <p className="-mt-1 text-center text-[13px] text-ink-3">We’ll send a push notification, not another email.</p>
          </>
        }
      >
      </AuthPage>
    );

  if (view === "queued")
    return (
      <AuthPage
        back={back}
        title="You’re in the queue"
        subtitle="Your code is reserved and will be sent as soon as we can, usually within 20 minutes."
        footer={
          <>
            <Button block variant="secondary" href="/scholarships">
              Browse scholarships meanwhile
            </Button>
            {DEMO_MODE && (
              <Button variant="text" size="md" block onClick={() => setView("entry")}>
                Demo: send it now
              </Button>
            )}
          </>
        }
      >
        <div className="flex items-center justify-between rounded-lg bg-surface px-5 py-4 shadow-1">
          <span className="text-[15px] text-ink-3">Estimated send</span>
          <span className="tabular text-[22px] font-[700] text-ink">~{st?.etaAt ? clock(st.etaAt) : "20 min"}</span>
        </div>
        <p className="text-[15px] leading-[21px] text-ink-3">Keep this page open or come back. {purpose === "signup" ? "Your sign-up details are saved." : "Nothing is lost."}</p>
        <p role="status" className="flex items-start gap-2.5 rounded-md bg-accent-soft px-4 py-3 text-[15px] leading-[21px] text-accent-soft-ink">
          <BellRing aria-hidden className="mt-0.5 size-4 shrink-0" /> Notification on. We’ll tell you here the moment your code is sent.
        </p>
      </AuthPage>
    );

  if (view === "expired")
    return (
      <AuthPage
        icon={<StateIcon tone="neutral"><TimerReset /></StateIcon>}
        back={back}
        title="Code expired"
        subtitle={<>The code for <b className="text-ink">{masked}</b> has expired.</>}
        footer={
          <Button block loading={busy} disabled={!canResend} onClick={() => void request(true)} data-testid="send-new-code">
            {canResend ? "Send a new code" : `Send a new code in ${mmss(resendIn)}`}
          </Button>
        }
      >
        <p className="text-[15px] leading-[21px] text-ink-2">This code expired after 10 minutes. That’s normal. We’ll send a fresh one.</p>
      </AuthPage>
    );

  if (view === "paused") {
    const left = retryAt ? retryAt - now : 0;
    return (
      <AuthPage
        icon={<StateIcon tone="warning"><ShieldAlert /></StateIcon>}
        back={back}
        title="Let’s take a short break"
        subtitle="For your security, we’ve paused new codes for this email for 15 minutes."
        footer={
          <>
            {left <= 0 ? (
              <Button block loading={busy} onClick={() => void request(true)}>
                Send a new code
              </Button>
            ) : (
              googleFallback
            )}
            <Button variant="text" block href="/too-many-attempts">
              Get help
            </Button>
          </>
        }
      >
        <p className="-mt-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-warning">Too many attempts</p>
        <div className="rounded-lg bg-surface px-5 py-4 text-center shadow-1">
          <p className="text-[15px] text-ink-3">Try again in</p>
          <p className="tabular text-[40px] font-[720] tracking-[-0.02em] text-ink" aria-live="off">
            {mmss(left)}
          </p>
        </div>
      </AuthPage>
    );
  }

  if (view === "help")
    return (
      <AuthPage
        back={() => setView("entry")}
        title="No email yet?"
        subtitle="Here’s what usually helps."
        footer={
          dailyLimit ? (
            <>
              {passwordHref && (
                <Button block href={passwordHref}>
                  Log in with your password
                </Button>
              )}
              {googleFallback}
            </>
          ) : (
            <Button block loading={busy} disabled={!canResend} onClick={() => void request(true)} data-testid="resend-code">
              {canResend ? "Resend code" : `Resend in ${mmss(resendIn)}`}
            </Button>
          )
        }
      >
        <ol className="flex flex-col gap-4">
          {[
            { t: "Check Spam, Promotions and Updates", d: "Search for “Providia”." },
            {
              t: "Is this the right email?",
              d: (
                <>
                  {masked} ·{" "}
                  <Link href={editHref} className="font-semibold text-accent-soft-ink underline underline-offset-2">
                    Edit
                  </Link>
                </>
              ),
            },
            { t: "Wait a minute", d: "Some inboxes are slow. We’ll tell you if it bounced." },
          ].map((x, i) => (
            <li key={x.t} className="flex gap-3.5">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-[13px] font-bold text-accent-soft-ink">
                {i + 1}
              </span>
              <span>
                <span className="block text-[16px] font-semibold text-ink">{x.t}</span>
                <span className="block text-[15px] leading-[21px] text-ink-3">{x.d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className={cn("rounded-md px-4 py-3 text-[15px] leading-[21px]", dailyLimit ? "bg-warning-soft text-warning" : "bg-surface-2 text-ink-2")}>
          {dailyLimit
            ? "You’ve used today’s 5 codes for this email. New codes are available tomorrow. You don’t need one to get in:"
            : `You can request ${st?.remainingToday ?? 5} more ${st?.remainingToday === 1 ? "code" : "codes"} today.`}
        </p>
      </AuthPage>
    );

  if (view === "error")
    return (
      <AuthPage
        icon={<StateIcon tone="warning"><MailWarning /></StateIcon>}
        back={back}
        title="We couldn’t send a code"
        subtitle={<>Something about <b className="text-ink">{email}</b> doesn’t look right.</>}
        footer={
          <Button block href={editHref}>
            Edit email
          </Button>
        }
      >
      </AuthPage>
    );

  /* ---------- 3.1 / 3.2 entry ---------- */
  return (
    <AuthPage
      back={back}
      title={title}
      subtitle={
        intro ?? (
          <>
            We sent an email to <b className="text-ink">{masked}</b>. Enter the 6-digit code from it, or tap the link in it on this device.{" "}
            <Link href={editHref} className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
              Wrong email? Edit
            </Link>
          </>
        )
      }
      footer={
        err ? (
          <Button
            block
            onClick={() => {
              setErr(null);
              setCode("");
              setTimeout(() => boxes.current?.focus(), 30);
            }}
            data-testid="try-again"
          >
            Try again
          </Button>
        ) : primary === "verify" ? (
          <>
            <Button block loading={busy} disabled={code.length !== 6} onClick={() => void verify(code)} data-testid="verify-code">
              Verify
            </Button>
            <Button variant="text" size="md" block icon={<ClipboardPaste strokeWidth={1.8} />} onClick={() => void paste()}>
              Paste code
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" block loading={busy} icon={<ClipboardPaste strokeWidth={1.8} />} onClick={() => void paste()} data-testid="paste-code">
              Paste code
            </Button>
            <p className="text-center text-[13px] text-ink-3">Or tap the link in the email.</p>
          </>
        )
      }
    >
      <CodeInput
        ref={boxes}
        value={code}
        onChange={(v) => {
          setCode(v);
          if (err) setErr(null);
        }}
        onComplete={(v) => primary === "paste" && void verify(v)}
        invalid={!!err}
        disabled={busy}
        describedBy="code-status"
      />
      {err && (
        <p role="alert" className="-mt-2 text-[15px] leading-[21px] text-danger">
          {err}
        </p>
      )}
      <div id="code-status" className="tabular -mt-1 flex items-center justify-between text-sm text-ink-3">
        <span>{st ? `Code expires in ${mmss(st.expiresAt - now)}` : ""}</span>
        {canResend ? (
          <button type="button" onClick={() => void request(true)} className="h-11 font-semibold text-accent-soft-ink underline-offset-2 hover:underline" data-testid="resend-code">
            Resend code
          </button>
        ) : (
          <span className="flex h-11 items-center">Resend in {mmss(resendIn)}</span>
        )}
      </div>
      <nav aria-label="Open your email" className="grid grid-cols-3 gap-2">
        {[
          { l: "Gmail", h: "https://mail.google.com/" },
          { l: "Outlook", h: "https://outlook.live.com/mail/" },
          { l: "Mail app", h: "mailto:" },
        ].map((m) => (
          <a
            key={m.l}
            href={m.h}
            target={m.h.startsWith("http") ? "_blank" : undefined}
            rel="noreferrer"
            className="flex h-12 items-center justify-center rounded-[14px] bg-surface text-sm font-semibold text-ink shadow-[inset_0_0_0_1px_var(--pv-line)] transition-transform active:scale-[0.97]"
          >
            {m.l}
          </a>
        ))}
      </nav>
      <p className="text-center text-sm text-ink-3">
        <button type="button" onClick={() => setView("help")} className="underline underline-offset-2 hover:text-ink">
          Can’t see it?
        </button>{" "}
        Check Spam or Promotions.
      </p>
      {DEMO_MODE && (
        <DemoHint>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              <b className="font-semibold">Demo build:</b> use code <b className="tabular font-bold tracking-wider">{DEMO_EMAIL_CODE}</b>
            </span>
            <button type="button" className="ml-auto inline-flex h-8 items-center gap-1 font-semibold underline underline-offset-2" aria-expanded={preview} onClick={() => setPreview((p) => !p)}>
              {preview ? "Hide" : "Preview"} the email
              <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", preview && "rotate-180")} />
            </button>
          </div>
          {preview && (
            <div className="mt-3 space-y-2">
              <CodeEmailPreview code={DEMO_EMAIL_CODE} name={name} purpose={purpose} />
              <button
                type="button"
                className="font-semibold underline underline-offset-2"
                onClick={() => {
                  demoAuthTools.expireCode(email);
                  setSt(services.auth.codeState(email));
                  setView("expired");
                }}
              >
                Demo: make this code expire
              </button>
            </div>
          )}
        </DemoHint>
      )}
    </AuthPage>
  );
}

function StateIcon({ children, tone }: { children: ReactNode; tone: "info" | "warning" | "neutral" | "accent" }) {
  const ring = { info: "bg-info-soft text-info", warning: "bg-warning-soft text-warning", neutral: "bg-surface-3 text-ink-2", accent: "bg-accent-soft text-accent" }[tone];
  return <div className={cn("grid size-16 place-items-center rounded-full [&_svg]:size-7 [&_svg]:stroke-[1.8]", ring)}>{children}</div>;
}

export { StateIcon };
