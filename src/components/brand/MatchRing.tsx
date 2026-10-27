"use client";

import { motion } from "framer-motion";
import { Check, CircleAlert } from "lucide-react";
import { useCalmMotion } from "@/lib/motion";

export interface MatchReason {
  label: string;
  status: "met" | "attention";
}

export function MatchRing({ score, label = "match", reasons = [], size = "lg" }: { score: number; label?: string; reasons?: MatchReason[]; size?: "sm" | "lg" }) {
  const calm = useCalmMotion();
  const safe = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - safe / 100);
  const dimension = size === "sm" ? "size-24" : "size-36";

  return (
    <div className="flex flex-col gap-4">
      <div className={`relative ${dimension} shrink-0`} role="img" aria-label={`${safe}% ${label}`}>
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--pv-line)" strokeWidth="7" />
          <motion.circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            className="text-accent-soft-ink"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: calm ? offset : circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={calm ? { duration: 0 } : { duration: 0.78, ease: [0.2, 0.8, 0.2, 1] }}
          />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <span className="tabular text-[28px] font-[760] tracking-[-0.04em]">{safe}%</span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{label}</span>
        </div>
      </div>
      {reasons.length ? (
        <ul className="grid gap-2 text-[14px] leading-5 text-ink-2" aria-label={`Why this ${label} score exists`}>
          {reasons.map((reason) => (
            <li key={reason.label} className="flex items-start gap-2">
              {reason.status === "met" ? (
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-soft-ink" strokeWidth={2} />
              ) : (
                <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={1.8} />
              )}
              <span>{reason.label}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
