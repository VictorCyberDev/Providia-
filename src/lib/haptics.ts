/**
 * Haptic cues via navigator.vibrate (Android Chrome; no-op on iOS/desktop).
 * Respects reduced-motion and the in-app "Haptics" preference.
 */
export type HapticKind = "tap" | "success" | "warning" | "error" | "select";

const PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 8,
  select: 5,
  success: [10, 40, 16],
  warning: [18, 60, 18],
  error: [30, 50, 30, 50, 30],
};

export function haptic(kind: HapticKind = "tap"): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (!("vibrate" in navigator)) return;
  const root = document.documentElement;
  if (root.dataset.haptics === "off" || root.dataset.motion === "reduce") return;
  try {
    navigator.vibrate(PATTERNS[kind]);
  } catch {
    /* ignore */
  }
}
