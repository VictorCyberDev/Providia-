"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";
import { useVariants } from "@/lib/motion";

/**
 * Pushed settings screen: back link, large title, optional lead icon.
 * Content column is capped so rows stay readable on desktop.
 */
export function SubPage({
  back = "/app/me",
  backLabel = "Me",
  title,
  subtitle,
  icon,
  iconTone = "accent",
  children,
  className,
  wide,
}: {
  back?: string;
  backLabel?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  iconTone?: "accent" | "danger" | "neutral";
  children: ReactNode;
  className?: string;
  wide?: boolean;
}) {
  const v = useVariants();
  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={v}
      className={cn(
        "mx-auto w-full",
        wide ? "max-w-4xl" : "max-w-2xl",
        className,
      )}
    >
      <Link
        href={back}
        className="-ml-2 mb-3 inline-flex h-11 items-center gap-1 rounded-full pl-1 pr-3 text-[15px] font-semibold text-accent-soft-ink hover:bg-accent-soft"
      >
        <ChevronLeft aria-hidden className="size-5" strokeWidth={2} />
        {backLabel}
      </Link>
      {title && (
        <header className="mb-6 flex flex-col gap-3">
          {icon && (
            <span
              aria-hidden
              className={cn(
                "grid size-14 place-items-center rounded-[18px] [&_svg]:size-7",
                iconTone === "danger"
                  ? "bg-danger-soft text-danger"
                  : iconTone === "neutral"
                    ? "bg-surface-3 text-ink-2"
                    : "bg-accent-soft text-accent-soft-ink",
              )}
            >
              {icon}
            </span>
          )}
          <div>
            <h1 className="text-balance text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink sm:text-[34px] sm:leading-10">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 text-pretty text-base leading-[23px] text-ink-3">
                {subtitle}
              </p>
            )}
          </div>
        </header>
      )}
      {children}
    </motion.div>
  );
}

/** Small icon + text note used for reassurance copy. */
export function Note({
  icon,
  children,
  className,
  tone = "neutral",
}: {
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
  tone?: "neutral" | "accent" | "warning";
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-[14px] px-3.5 py-3 text-sm leading-5 [&_svg]:mt-px [&_svg]:size-[18px] [&_svg]:shrink-0",
        tone === "accent"
          ? "bg-accent-soft text-accent-soft-ink"
          : tone === "warning"
            ? "bg-warning-soft text-ink"
            : "bg-surface-2 text-ink-2",
        className,
      )}
    >
      {icon}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
