import { cn } from "@/lib/cn";

/** Providia mark: a "P" whose bowl rises into a guiding spark. Geometry mirrors design/logo-mark.svg. */
export function LogoMark({ className, title = "Providia", tile = true }: { className?: string; title?: string; tile?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={title} className={cn("size-8", className)}>
      {tile && <rect width="100" height="100" rx="26" fill="var(--pv-accent)" />}
      <g fill="none" stroke={tile ? "var(--pv-accent-ink)" : "currentColor"} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round">
        <path d="M34 78V32" />
        <path d="M34 32h17a16 16 0 0 1 0 32H34" />
      </g>
      <path d="M74 17l3.2 7.8L85 28l-7.8 3.2L74 39l-3.2-7.8L63 28l7.8-3.2z" fill={tile ? "var(--pv-accent-ink)" : "currentColor"} />
    </svg>
  );
}

export function Wordmark({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={cn("size-8", markClassName)} title="" />
      <span className="text-[19px] font-bold tracking-[-0.035em] text-ink">Providia</span>
      <span className="sr-only">Providia</span>
    </span>
  );
}
