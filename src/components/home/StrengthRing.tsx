"use client";
import { animate, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useCalmMotion } from "@/lib/motion";
import { useSessionOnce } from "./useSessionOnce";

/**
 * Profile-strength ring (Motion: ring token 900ms, glide). Fills from 0 and
 * counts up once per session; afterwards, and under reduced motion, it shows
 * the final value at once.
 */
export function StrengthRing({ pct, size = 64 }: { pct: number; size?: number }) {
  const calm = useCalmMotion();
  const first = useSessionOnce("ring");
  const play = first && !calm;
  const num = useRef<HTMLSpanElement>(null);
  const stroke = 6;
  const r = (size - stroke) / 2;

  useEffect(() => {
    if (!play) return;
    const ctl = animate(0, pct, {
      duration: 0.9,
      ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (v) => {
        if (num.current) num.current.textContent = `${Math.round(v)}%`;
      },
    });
    return () => ctl.stop();
  }, [play, pct]);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Profile ${pct}% complete`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-surface-3)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--pv-accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: play ? 0 : pct / 100 }}
          animate={{ pathLength: pct / 100 }}
          transition={play ? { duration: 0.9, ease: [0.2, 0.8, 0.2, 1] } : { duration: 0 }}
        />
      </svg>
      <span ref={num} aria-hidden className="tabular absolute inset-0 grid place-items-center text-[16px] font-bold tracking-[-0.02em] text-ink">
        {play ? "0%" : `${pct}%`}
      </span>
    </div>
  );
}
