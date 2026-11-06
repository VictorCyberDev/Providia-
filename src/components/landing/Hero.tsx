"use client";
import Link from "next/link";
import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useCalmMotion } from "@/lib/motion";
import { useMedia } from "@/lib/useMedia";
import { ArticleScreen, HomeScreen } from "./Phones";

/**
 * Hero: one primary action + Log in, no invented stats. Phone mockups are HTML/CSS
 * with parallax; reduced motion and mobile keep the composition calm.
 */
export function Hero() {
  const reduced = useCalmMotion();
  const desktop = useMedia("(min-width: 1024px)");
  const calm = reduced || !desktop;
  const { scrollY } = useScroll();
  const backY = useTransform(scrollY, [0, 800], [0, 800 * 0.15]);
  const frontY = useTransform(scrollY, [0, 800], [0, -800 * 0.1]);

  return (
    <section className="mx-auto grid overflow-x-clip max-w-[1440px] items-center gap-10 px-5 pb-8 pt-6 sm:pt-10 lg:grid-cols-[1.1fr_1fr] lg:px-[120px] lg:pb-[60px] lg:pt-[90px]">
      <div className="flex flex-col items-start gap-5 lg:gap-7">
        <span className="inline-flex h-8 items-center gap-[5px] whitespace-nowrap rounded-full bg-accent-soft px-3 text-[13px] font-semibold text-accent-soft-ink">
          <Sparkles aria-hidden strokeWidth={1.8} className="size-3.5" />
          Free to start · for students and early-career people worldwide
        </span>
        <h1 className="text-[44px] font-[760] leading-[46px] tracking-[-0.05em] sm:text-[64px] sm:leading-[64px] lg:text-[84px] lg:leading-[84px] lg:tracking-[-0.055em]">
          Find the right opportunity. Get ready for it. Move forward.
        </h1>
        <p className="max-w-[560px] text-[17px] leading-[26px] text-ink-2 lg:text-[22px] lg:leading-8">
          Providia matches you with verified scholarships, fellowships, internships and career paths, then shows what is missing and what to do next.
        </p>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Button href="/signup" iconRight={<ArrowRight aria-hidden />} className="h-[58px] w-full sm:w-auto">
            Get started
          </Button>
          <Button href="/login" variant="secondary" className="h-[58px] max-sm:hidden">
            Log in
          </Button>
        </div>
        <span className="text-[14px] text-ink-3">No card needed · We never ask for application fees</span>
        <Link href="/fit-check" className="inline-flex min-h-10 items-center text-[15px] font-semibold text-accent-soft-ink underline underline-offset-4 hover:text-ink">
          Try the free one-minute Scholarship Fit Check
        </Link>
      </div>

      <div className="relative mx-auto h-[400px] w-full max-w-[560px] lg:h-[640px]">
        <div aria-hidden className="pv-glow absolute left-1/2 top-[20px] size-[420px] -translate-x-1/2 rounded-full lg:left-[40px] lg:top-[40px] lg:size-[520px] lg:translate-x-0" />
        <motion.div style={calm ? undefined : { y: backY }} className="absolute left-[calc(50%-176px)] top-[40px] scale-[0.7] origin-top-left lg:left-[60px] lg:top-[70px] lg:scale-100">
          <div className="-rotate-[4deg]">
            <HomeScreen />
          </div>
        </motion.div>
        <motion.div style={calm ? undefined : { y: frontY }} className="absolute left-[calc(50%+2px)] top-[10px] scale-[0.7] origin-top-left lg:left-[290px] lg:top-[20px] lg:scale-100">
          <div className="rotate-[3deg]">
            <ArticleScreen />
          </div>
        </motion.div>
      </div>
    </section>
  );
}
