import type { ReactNode } from "react";
import { SampleTag } from "@/components/ui/Badge";
import { cn } from "@/lib/cn";

/** Admin card section: title, optional meta/action, "Sample" marker. */
export function Panel({
  id,
  title,
  meta,
  action,
  children,
  className,
}: {
  id?: string;
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const hid = id ? `${id}-h` : undefined;
  return (
    <section id={id} aria-labelledby={hid} className={cn("flex min-w-0 scroll-mt-32 flex-col gap-4 rounded-lg bg-surface p-5 shadow-1 sm:p-[22px] lg:scroll-mt-6", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <h2 id={hid} className="flex flex-wrap items-center gap-2 text-[17px] font-bold leading-[22px]">
            {title}
            <SampleTag />
          </h2>
          {meta && <p className="mt-1 text-[13px] leading-[18px] text-ink-3">{meta}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Single-series horizontal bar list with values as text (no information by colour alone). */
export function BarList({
  rows,
  max,
  format = (v) => v.toLocaleString("en-GB"),
  label,
}: {
  rows: Array<{ label: string; value: number }>;
  max?: number;
  format?: (v: number) => string;
  label: string;
}) {
  const top = max ?? Math.max(...rows.map((r) => r.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(92px,34%)_minmax(0,1fr)_auto] items-center gap-3 text-[14px]">
          <span className="truncate text-ink-2">{r.label}</span>
          <span className="h-3 overflow-hidden rounded-r-[4px] bg-surface-2" aria-hidden>
            <span className="block h-full rounded-r-[4px] bg-[var(--pv-chart-1)]" style={{ width: `${Math.max(1.5, (r.value / top) * 100)}%` }} />
          </span>
          <span className="tabular min-w-12 text-right font-semibold">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}
