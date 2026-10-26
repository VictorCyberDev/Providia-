import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Small server-rendered building blocks for Learn. No client components: forms are plain HTML posts that work without JavaScript,
 * which keeps lesson pages light on slow connections.
 */
export const btn = {
  primary: "inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-accent px-5 text-[16px] font-semibold text-accent-ink shadow-accent transition-[filter,transform] hover:brightness-[1.04] active:scale-[0.98]",
  secondary: "inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] border border-line bg-surface px-5 text-[16px] font-semibold text-ink transition-colors hover:bg-surface-2",
  quiet: "inline-flex min-h-11 items-center justify-center gap-2 rounded-[12px] bg-surface-2 px-4 text-[15px] font-semibold text-ink transition-colors hover:bg-surface-3",
} as const;

export function ProgressBar({ value, label, className }: { value: number; label: string; className?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label} className="h-2 overflow-hidden rounded-full bg-surface-3">
        <div className="h-full rounded-full bg-accent" style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}

export function Chip({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "warning" | "danger" }) {
  const t = { neutral: "bg-surface-2 text-ink-2", accent: "bg-accent-soft text-accent-soft-ink", warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-danger" }[tone];
  return <span className={cn("inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold leading-none whitespace-nowrap", t)}>{children}</span>;
}

export function Notice({ title, children, tone = "neutral" }: { title: string; children?: ReactNode; tone?: "neutral" | "warning" | "accent" | "danger" }) {
  const t = { neutral: "bg-surface-2", warning: "bg-warning-soft", accent: "bg-accent-soft", danger: "bg-danger-soft" }[tone];
  return (
    <div role="status" className={cn("rounded-lg px-4 py-3.5 text-[15px] leading-6 text-ink-2", t)}>
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

/** What a signed-out visitor sees where tracking, scoring or certificates need an account. */
export function SignInPrompt({ next, children }: { next: string; children?: ReactNode }) {
  return (
    <Notice title="Sign in to track this">
      <p>{children ?? "Reading is free for everyone. An account saves your progress, scores your checkpoints on our server and lets you resume where you left off."}</p>
      <p className="mt-3 flex flex-wrap gap-3">
        <Link href={`/login?next=${encodeURIComponent(next)}`} className={btn.primary}>Sign in</Link>
        <Link href={`/signup?next=${encodeURIComponent(next)}`} className={btn.secondary}>Create an account</Link>
      </p>
    </Notice>
  );
}

/** Shown when accounts are not configured in this build, so tracking is genuinely unavailable. */
export function BackendOff() {
  return <Notice title="Progress tracking is not available here" tone="warning"><p>This build has no connected account service, so progress, scored checkpoints and certificates are switched off. All lesson text stays readable.</p></Notice>;
}

export const PROBLEM_COPY: Record<string, string> = {
  "rate-limited": "You are submitting too quickly. Wait a few minutes and try again.",
  "bad-answers": "Choose an answer for the questions you can, one choice each, then submit.",
  "unknown-lesson": "That lesson is not part of this course.",
  "version-drift": "This course changed without a new version number, so tracking is paused until it is republished.",
  "stale-attempt": "This course was updated after you started. Start a new attempt on the current version.",
  "attempt-not-open": "That attempt was already graded.",
  "attempt-not-found": "That attempt could not be found.",
  "not-complete": "Every completion requirement must be met first.",
  "bad-name": "Enter your name as it should appear: 2 to 80 letters.",
  conflict: "That action conflicts with the current state.",
  unavailable: "Progress tracking is temporarily unavailable. Your earlier progress is safe.",
};
