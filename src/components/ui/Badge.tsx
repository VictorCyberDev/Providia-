import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type Tone = "neutral" | "accent" | "gold" | "danger" | "warning" | "info" | "success" | "outline";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-2",
  accent: "bg-accent-soft text-accent-soft-ink",
  success: "bg-success-soft text-accent-soft-ink",
  gold: "bg-gold-soft text-gold",
  danger: "bg-danger-soft text-danger-ink",
  warning: "bg-warning-soft text-warning",
  info: "bg-info-soft text-info",
  outline: "text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line-strong)]",
};

export function Badge({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-[5px] rounded-full px-[9px] text-xs font-semibold leading-none whitespace-nowrap [&_svg]:size-3.5", tones[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

/** "Sample" marker required on every fictional record. */
export function SampleTag({ className }: { className?: string }) {
  return (
    <Badge tone="outline" className={cn("h-5 px-2 text-[11px] uppercase tracking-[0.06em]", className)}>
      Sample
    </Badge>
  );
}
