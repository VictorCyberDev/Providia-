import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * A product section: eyebrow-free title (h2), an optional single action, optional source line, then content.
 * Server-safe. Every module on Mission Control and the Twin uses it, so headings, spacing and the "where did this come from" line
 * are the same everywhere (docs/DESIGN_SYSTEM.md, "Section").
 */
export function Section({
  id,
  title,
  action,
  note,
  children,
  className,
  surface = "card",
}: {
  id: string;
  title: string;
  action?: { href: string; label: string };
  /** One quiet line under the title (source and "why"). */
  note?: ReactNode;
  children: ReactNode;
  className?: string;
  /** "card" wraps the content in a surface; "bare" leaves it open for lists that carry their own container. */
  surface?: "card" | "bare";
}) {
  return (
    <section aria-labelledby={`${id}-h`} data-testid={`sec-${id}`} className={cn("min-w-0", className)}>
      <div className="mb-3 flex items-baseline justify-between gap-3 px-1">
        <h2 id={`${id}-h`} className="pv-section-title">
          {title}
        </h2>
        {action && (
          <Link href={action.href} className="-my-2 inline-flex min-h-11 shrink-0 items-center text-[15px] font-[600] text-accent-soft-ink hover:underline">
            {action.label}
          </Link>
        )}
      </div>
      {note && <p className="pv-meta -mt-2 mb-3 px-1">{note}</p>}
      {surface === "card" ? <div className="rounded-xl bg-surface p-5 shadow-1 sm:p-6">{children}</div> : children}
    </section>
  );
}
