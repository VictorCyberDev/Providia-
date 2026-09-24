"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { AlertTriangle, Check, ChevronLeft, PenLine } from "lucide-react";
import { cn } from "@/lib/cn";
import type { ReqTone } from "./model";

/** Push-screen header (canvas: glass bar, back button, centred title + one-line subtitle). */
export function SubHeader({ title, subtitle, back, right }: { title: ReactNode; subtitle?: ReactNode; back?: string; right?: ReactNode }) {
  const router = useRouter();
  return (
    <div className="sticky top-0 z-30 -mx-5 mb-5 flex h-[60px] items-center gap-2 bg-glass px-2 shadow-[inset_0_-1px_0_var(--pv-line)] backdrop-blur-xl backdrop-saturate-150 sm:-mx-6 lg:static lg:mx-0 lg:mb-8 lg:h-auto lg:bg-transparent lg:px-0 lg:shadow-none lg:backdrop-blur-none">
      {back ? (
        <Link href={back} aria-label="Back" className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface-2 lg:-ml-2">
          <ChevronLeft aria-hidden className="size-5" strokeWidth={1.8} />
        </Link>
      ) : (
        <button type="button" aria-label="Back" onClick={() => router.back()} className="grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface-2 lg:-ml-2">
          <ChevronLeft aria-hidden className="size-5" strokeWidth={1.8} />
        </button>
      )}
      <div className="flex min-w-0 flex-1 flex-col items-center lg:items-start">
        <h1 className="max-w-full truncate text-[17px] font-[650] leading-[22px] text-ink lg:text-[28px] lg:font-[720] lg:leading-[33px] lg:tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="max-w-full truncate text-[12px] leading-4 text-ink-3 lg:mt-1 lg:text-[15px] lg:leading-5">{subtitle}</p>}
      </div>
      <div className="flex min-w-11 justify-end gap-1">{right}</div>
    </div>
  );
}

/** Canvas readiness ring: thick track, % inside. The ring fill shows instantly under reduced motion (CSS). */
export function ReadinessRing({ pct, size = 72, stroke = 8, className, label = "Ready" }: { pct: number | null; size?: number; stroke?: number; className?: string; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, pct ?? 0));
  const low = pct !== null && v < 0.5;
  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
      role="img"
      aria-label={pct === null ? `${label}: not known yet` : `${label}: ${Math.round(v * 100)}%`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={low ? "var(--pv-warning)" : "var(--pv-accent)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: "stroke-dashoffset 600ms var(--pv-ease-emphasized)" }}
        />
      </svg>
      <span aria-hidden className={cn("tabular absolute inset-0 grid place-items-center font-bold tracking-[-0.02em] text-ink", size >= 64 ? "text-[18px]" : v >= 1 ? "text-[11.5px]" : "text-[13px]")}>
        {pct === null ? "–" : `${Math.round(v * 100)}%`}
      </span>
    </div>
  );
}

export function SectionLabel({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <h2 id={id} className={cn("px-1 text-[13px] font-[650] uppercase tracking-[0.02em] text-ink-3", className)}>
      {children}
    </h2>
  );
}

/** Status dot used on requirement rows. Icon + text carry the meaning, never colour alone. */
export function StatusDot({ tone }: { tone: ReqTone }) {
  if (tone === "done")
    return (
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
        <Check aria-hidden className="size-[15px]" strokeWidth={2.4} />
      </span>
    );
  if (tone === "draft")
    return (
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-soft-ink">
        <PenLine aria-hidden className="size-[15px]" strokeWidth={2} />
      </span>
    );
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-warning-soft text-warning">
      <AlertTriangle aria-hidden className="size-[15px]" strokeWidth={2} />
    </span>
  );
}

/** Amber "You review" / info cues from the canvas. */
export function Cue({ tone = "warning", icon, children, className }: { tone?: "warning" | "accent" | "info" | "neutral"; icon?: ReactNode; children: ReactNode; className?: string }) {
  const t = {
    warning: "bg-warning-soft text-warning",
    accent: "bg-accent-soft text-accent-soft-ink",
    info: "bg-info-soft text-info",
    neutral: "bg-surface-2 text-ink-2",
  }[tone];
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[14px] px-3.5 py-3 text-[14px] leading-5 [&_svg]:mt-px [&_svg]:size-[18px] [&_svg]:shrink-0", t, className)}>
      {icon}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Small "AI suggestion · sample" label required on every AI output in demo mode. */
export function AiLabel({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full bg-info-soft px-2.5 text-[12px] font-semibold text-info", className)}>
      <svg aria-hidden viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      </svg>
      AI suggestion · sample
    </span>
  );
}

/** Pill chip (32px visual, 44px target) used for suggestions and refine options. */
export function PillChip({ children, onClick, active, disabled, className }: { children: ReactNode; onClick?: () => void; active?: boolean; disabled?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "relative inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition-[background-color,color,transform] duration-100 active:scale-[0.97] disabled:opacity-40",
        "before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']",
        active ? "bg-ink text-bg" : "text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)] hover:bg-surface-2 hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}
