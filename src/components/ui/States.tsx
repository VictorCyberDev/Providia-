import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton rounded-md", className)} />;
}

/** Shared visual for empty / error / offline / success states. */
export function StateView({
  icon,
  title,
  body,
  action,
  tone = "neutral",
  className,
  compact,
}: {
  icon?: ReactNode;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  tone?: "neutral" | "danger" | "accent" | "warning";
  className?: string;
  compact?: boolean;
}) {
  const ring = {
    neutral: "bg-surface-3 text-ink-2",
    danger: "bg-danger-soft text-danger",
    accent: "bg-accent-soft text-accent",
    warning: "bg-warning-soft text-warning",
  }[tone];
  return (
    <div className={cn("mx-auto flex max-w-sm flex-col items-center text-center", compact ? "py-8" : "py-14", className)}>
      {icon && <div className={cn("mb-5 grid size-16 place-items-center rounded-full [&_svg]:size-7", ring)}>{icon}</div>}
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      {body && <div className="mt-2 text-[15px] leading-6 text-ink-3">{body}</div>}
      {action && <div className="mt-6 flex flex-wrap justify-center gap-3">{action}</div>}
    </div>
  );
}
