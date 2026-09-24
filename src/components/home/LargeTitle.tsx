"use client";
import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Collapsing large title (Motion board): the 34px title shrinks into the 17px
 * glass nav title between scroll 0 and 52px, tied directly to scroll position
 * (no easing). The glass bar appears as content passes under it. Phones only;
 * desktop keeps the large title in flow.
 */
export function LargeTitle({
  title,
  eyebrow,
  subtitle,
  back,
  backLabel = "Back",
  actions,
  barActions,
  size = "large",
  className,
}: {
  title: string;
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  /** href for the back button; when set the bar is always visible. */
  back?: string;
  backLabel?: string;
  /** In-flow actions to the right of the large title. */
  actions?: ReactNode;
  /** Actions shown in the collapsed nav bar (phones). */
  barActions?: ReactNode;
  /** "large" = 34/40 (Home, Explore), "page" = 30/35 (pushed screens). */
  size?: "large" | "page";
  className?: string;
}) {
  const { scrollY } = useScroll();
  const bigOpacity = useTransform(scrollY, [0, 44], [1, 0]);
  const bigScale = useTransform(scrollY, [0, 52], [1, 0.94]);
  const smallOpacity = useTransform(scrollY, [28, 52], [0, 1]);
  const barBg = useTransform(scrollY, [0, 52], [back ? 1 : 0, 1]);

  return (
    <>
      {/* Phone nav bar */}
      <div className={cn("pointer-events-none sticky top-0 z-30 -mx-5 -mt-4 pt-safe sm:-mx-6 lg:hidden", !back && "-mb-[52px]")}>
        <motion.div aria-hidden style={{ opacity: barBg }} className="hairline-b absolute inset-0 bg-[color-mix(in_srgb,var(--pv-bg)_90%,transparent)] backdrop-blur-[20px] backdrop-saturate-[1.6]" />
        <div className="relative flex h-[52px] items-center gap-1 px-2 [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
          <div className="flex w-[88px] shrink-0 items-center">
            {back && (
              <Link
                href={back}
                aria-label={backLabel}
                className="inline-flex size-11 items-center justify-center rounded-full text-ink transition-transform active:scale-[0.92]"
              >
                <ChevronLeft aria-hidden className="size-6" strokeWidth={2} />
              </Link>
            )}
          </div>
          <motion.span aria-hidden style={{ opacity: smallOpacity }} className="min-w-0 flex-1 truncate text-center text-[17px] font-[650] text-ink">
            {title}
          </motion.span>
          <div className="flex w-[88px] shrink-0 items-center justify-end gap-1">{barActions}</div>
        </div>
      </div>

      <header className={cn("mb-5 flex items-center justify-between gap-3", back ? "pt-3 lg:pt-0" : "pt-2 lg:pt-0", className)}>
        <motion.div style={{ opacity: bigOpacity, scale: bigScale }} className="min-w-0 origin-left">
          {back && (
            <Link href={back} className="mb-3 hidden items-center gap-1 text-[15px] font-semibold text-accent-soft-ink hover:underline lg:inline-flex">
              <ChevronLeft aria-hidden className="size-4" /> {backLabel}
            </Link>
          )}
          {eyebrow && <p className="text-[15px] text-ink-3">{eyebrow}</p>}
          <h1
            className={cn(
              "font-[720] tracking-[-0.03em] text-ink",
              size === "large" ? "text-[34px] leading-[40px]" : "text-[30px] leading-[35px]",
            )}
          >
            {title}
          </h1>
          {subtitle && <p className="mt-2.5 max-w-2xl text-[16px] leading-[23px] text-ink-3">{subtitle}</p>}
        </motion.div>
        {actions && <div className="flex shrink-0 items-center gap-2 self-center">{actions}</div>}
      </header>
    </>
  );
}
