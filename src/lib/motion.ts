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

export const spring = {
  snappy: { type: "spring", stiffness: 520, damping: 38, mass: 0.8 } as Transition,
  gentle: { type: "spring", stiffness: 280, damping: 32 } as Transition,
  sheet: { type: "spring", stiffness: 380, damping: 40, mass: 0.9 } as Transition,
  bouncy: { type: "spring", stiffness: 420, damping: 22 } as Transition,
};

export const ease = {
  standard: [0.2, 0, 0, 1] as const,
  emphasized: [0.3, 0, 0, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.42, ease: ease.emphasized } },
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
