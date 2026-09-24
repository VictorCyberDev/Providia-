import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-lg bg-surface shadow-1", className)} {...rest} />;
}

/** One UI–style grouped list container. */
export function Group({ className, title, children, footer }: { className?: string; title?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <section className={cn("space-y-2", className)}>
      {title && <h2 className="px-1 text-[15px] font-[650] text-ink">{title}</h2>}
      <div className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">{children}</div>
      {footer && <p className="px-4 text-[13px] leading-5 text-ink-3">{footer}</p>}
    </section>
  );
}
