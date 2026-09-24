"use client";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { IconButton } from "@/components/ui/Button";
import { LogoMark } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";
import { useVariants } from "@/lib/motion";

/**
 * Full-screen auth/onboarding frame.
 * Phone: back button top-left, content, one primary action pinned in the thumb zone (safe-area aware).
 * Desktop (md+): sits inside the (auth) layout's centred 440px column; the action area flows after the content.
 */
export function AuthPage({
  back,
  topRight,
  progress,
  mark,
  icon,
  title,
  subtitle,
  children,
  footer,
  center,
  className,
  titleId,
}: {
  /** href, handler, or false to hide. Default: router.back(). */
  back?: string | (() => void) | false;
  topRight?: ReactNode;
  /** 0–1 progress for one-question-per-screen flows. */
  progress?: number;
  /** Show the Providia mark above the title (entry screens). */
  mark?: boolean;
  /** State illustration above the title (e.g. expired, paused). */
  icon?: ReactNode;
  title?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  center?: boolean;
  className?: string;
  titleId?: string;
}) {
  const router = useRouter();
  const v = useVariants();
  const showBack = back !== false;
  return (
    <div className={cn("flex min-h-[calc(100dvh-1.75rem)] flex-col md:min-h-0", className)}>
      <div className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 bg-bg/90 px-3 backdrop-blur md:static md:bg-transparent md:px-0 md:backdrop-blur-none">
        {showBack ? (
          typeof back === "string" ? (
            <IconButton label="Back" href={back} className="md:-ml-2.5">
              <ChevronLeft className="size-6" strokeWidth={1.8} aria-hidden />
            </IconButton>
          ) : (
            <IconButton label="Back" onClick={typeof back === "function" ? back : () => router.back()} className="md:-ml-2.5">
              <ChevronLeft className="size-6" strokeWidth={1.8} aria-hidden />
            </IconButton>
          )
        ) : (
          <span className="size-11" aria-hidden />
        )}
        <div className="flex min-w-0 flex-1 justify-center">
          {progress !== undefined && (
            <div
              role="progressbar"
              aria-label="Progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
              className="h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-surface-3"
            >
              <div className="h-full origin-left rounded-full bg-accent transition-transform duration-500 ease-emphasized" style={{ transform: `scaleX(${Math.max(0.04, progress)})` }} />
            </div>
          )}
        </div>
        <div className="flex min-w-11 justify-end">{topRight}</div>
      </div>

      <motion.main
        id="main"
        initial="hidden"
        animate="show"
        variants={v}
        className={cn("flex flex-1 flex-col gap-6 px-5 pb-6 pt-2 md:px-0 md:pb-2", center && "justify-center text-center")}
      >
        {(title || mark || icon) && (
          <div className={cn("flex flex-col gap-3.5", center && "items-center")}>
            {mark && <LogoMark className="size-10" title="" />}
            {icon}
            {title && (
              <div className="space-y-2.5">
                <h1 id={titleId} className="text-[30px] font-[720] leading-[35px] tracking-[-0.03em] text-ink">
                  {title}
                </h1>
                {subtitle && <div className="text-base leading-[23px] text-ink-3">{subtitle}</div>}
              </div>
            )}
          </div>
        )}
        {children}
      </motion.main>

      {footer && (
        <div className="sticky bottom-0 z-20 shrink-0 bg-gradient-to-t from-bg from-70% to-transparent px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-4 md:static md:bg-none md:px-0 md:pb-0">
          <div className="flex flex-col gap-3">{footer}</div>
        </div>
      )}
    </div>
  );
}

/** Thin "or" divider between equal-weight options. */
export function OrDivider({ label = "or" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-ink-3" role="separator">
      <span className="h-px flex-1 bg-line" aria-hidden />
      <span>{label}</span>
      <span className="h-px flex-1 bg-line" aria-hidden />
    </div>
  );
}

/** Native checkbox + label row used for the required checks and consent cards. */
export function CheckRow({
  id,
  checked,
  onChange,
  children,
  hint,
  invalid,
}: {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  hint?: ReactNode;
  invalid?: boolean;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-invalid={invalid || undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn("mt-px size-[22px] shrink-0 rounded-md accent-[var(--pv-accent)]", invalid && "outline outline-2 outline-offset-2 outline-danger")}
      />
      <label htmlFor={id} className="text-[15px] leading-[21px] text-ink">
        {children}
        {hint && (
          <span id={`${id}-hint`} className="mt-0.5 block text-[13px] leading-[18px] text-ink-3">
            {hint}
          </span>
        )}
      </label>
    </div>
  );
}

/** Demo-only hint card (e.g. "Demo build: use code 123456"). */
export function DemoHint({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <aside aria-label="Demo hint" className={cn("rounded-md border border-dashed border-gold/40 bg-gold-soft px-4 py-3 text-[13px] leading-[18px] text-gold", className)}>
      {children}
    </aside>
  );
}
