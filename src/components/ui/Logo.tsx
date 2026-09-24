import { cn } from "@/lib/cn";

/**
 * Providia mark (Design System v1.0): a single-stroke P whose bowl opens forward,
 * guided by a small four-point star. Mark only below 48px; the star is never removed.
 */
export function LogoMark({ className, title = "Providia" }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 48 48" role={title ? "img" : undefined} aria-label={title || undefined} aria-hidden={title ? undefined : true} className={cn("size-8 text-accent", className)}>
      <path d="M14 42V10h12.5a9.5 9.5 0 0 1 0 19H14" fill="none" stroke="currentColor" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M37 3.5l1.7 4.6 4.6 1.7-4.6 1.7L37 16.1l-1.7-4.6-4.6-1.7 4.6-1.7z" fill="currentColor" />
    </svg>
  );
}

/** Primary lockup: mark + lowercase wordmark, Inter 720, −4.5% tracking. */
export function Wordmark({ className, markClassName, size = 22 }: { className?: string; markClassName?: string; size?: number }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={cn("shrink-0", markClassName)} title="" />
      <span className="font-[720] leading-none tracking-[-0.045em] text-ink" style={{ fontSize: size }} aria-hidden>
        providia
      </span>
      <span className="sr-only">Providia</span>
    </span>
  );
}
