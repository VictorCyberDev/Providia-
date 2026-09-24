import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Large-title header (iOS large title / One UI reach header). One primary action max. */
export function PageHeader({ title, eyebrow, subtitle, action, className }: { title: ReactNode; eyebrow?: ReactNode; subtitle?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <header className={cn("mb-6 flex flex-wrap items-end gap-x-4 gap-y-3 pt-2 lg:mb-8", className)}>
      <div className="min-w-0 flex-1">
        {eyebrow && <p className="mb-1.5 text-[13px] font-semibold uppercase tracking-[0.07em] text-ink-3">{eyebrow}</p>}
        <h1 className="text-[30px] font-bold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[36px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15px] leading-6 text-ink-3 sm:text-base">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}
