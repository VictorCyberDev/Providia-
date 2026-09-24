"use client";
/**
 * Motion system (see docs/MOTION.md).
 * - Springs for anything the finger touches, tweens for fades.
 * - Only transform + opacity are animated (compositor-only → 60fps).
 * - Reduced motion: movement collapses to opacity fades; shared-element and
 *   parallax are disabled; durations ≤ 120ms.
 */
import { useReducedMotion, type Transition, type Variants } from "framer-motion";
import { useStore } from "./store";

/**
 * Springs in Apple's designer-friendly form (duration + bounce ≈ response + damping).
 * Critically damped (bounce 0) by default; bounce only when a gesture carried momentum.
 */
export const spring = {
  snappy: { type: "spring", duration: 0.32, bounce: 0 } as Transition,
  gentle: { type: "spring", duration: 0.45, bounce: 0 } as Transition,
  sheet: { type: "spring", duration: 0.42, bounce: 0 } as Transition,
  bouncy: { type: "spring", duration: 0.4, bounce: 0.2 } as Transition,
};

/** Strong custom curves (mirrors design/tokens.css --pv-ease-*). Never ease-in on UI. */
export const ease = {
  out: [0.23, 1, 0.32, 1] as const,
  inOut: [0.77, 0, 0.175, 1] as const,
  drawer: [0.32, 0.72, 0, 1] as const,
  standard: [0.23, 1, 0.32, 1] as const,
  emphasized: [0.32, 0.72, 0, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
};

/** Entrance: small 8px rise + fade, strong ease-out, under 300ms of perceived motion. */
export const fadeUp: Variants = {
  hidden: { opacity: 0, transform: "translateY(8px)" },
  show: { opacity: 1, transform: "translateY(0px)", transition: { duration: 0.38, ease: ease.out } },
};

export const fadeOnly: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.12 } },
};

export const stagger = (step = 0.045, delay = 0): Variants => ({
  hidden: {},
  show: { transition: { staggerChildren: step, delayChildren: delay } },
});

const selectMotion = (s: { settings: { motion: string } }) => s.settings.motion;

/** True when the OS or the in-app setting asks for reduced motion. */
export function useCalmMotion(): boolean {
  const os = useReducedMotion();
  const pref = useStore(selectMotion);
  return Boolean(os) || pref === "reduce";
}

/** Pick variants honouring reduced motion. */
export function useVariants(v: Variants = fadeUp): Variants {
  return useCalmMotion() ? fadeOnly : v;
}
