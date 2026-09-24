"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";

/** One UI–style settings row. Renders a Link, button, or static div. */
export function ListRow({
  icon,
  iconBg = "bg-surface-3 text-ink-2",
  title,
  subtitle,
  value,
  href,
  onClick,
  chevron = true,
  danger,
  className,
}: {
  icon?: ReactNode;
  iconBg?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  value?: ReactNode;
  href?: string;
  onClick?: () => void;
  chevron?: boolean;
  danger?: boolean;
  className?: string;
}) {
  const inner = (
    <>
      {icon && <span className={cn("grid size-9 shrink-0 place-items-center rounded-[11px] [&_svg]:size-[18px]", iconBg)}>{icon}</span>}
      <span className="min-w-0 flex-1 text-left">
        <span className={cn("block text-[15px] font-medium", danger ? "text-danger" : "text-ink")}>{title}</span>
        {subtitle && <span className="mt-0.5 block text-[13px] leading-5 text-ink-3">{subtitle}</span>}
      </span>
      {value && <span className="shrink-0 text-[15px] text-ink-3">{value}</span>}
      {(href || onClick) && chevron && <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />}
    </>
  );
  const cls = cn("flex min-h-14 w-full items-center gap-3.5 px-4 py-2.5 transition-colors", (href || onClick) && "hover:bg-surface-2 active:bg-surface-3", className);
  if (href) {
    return (
      <Link href={href} className={cls} onClick={() => haptic("select")}>
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        className={cls}
        onClick={() => {
          haptic("select");
          onClick();
        }}
      >
        {inner}
      </button>
    );
  }
  return <div className={cls}>{inner}</div>;
}
