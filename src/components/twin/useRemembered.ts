"use client";
import { useEffect, useMemo } from "react";

/**
 * The value this browser saw last time (a per-viewer convenience: where a meter should ease FROM). Returns null on the first visit or when
 * storage is unavailable, and stores `value` once the component has shown it. Never used for anything the page must remember. Only call it
 * from components that render after hydration (every /app page does), because it reads localStorage while rendering.
 */
export function useRemembered(key: string, value: number | null): number | null {
  const previous = useMemo(() => {
    try {
      const raw = window.localStorage.getItem(key);
      const n = raw === null ? NaN : Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch {
      return null; // private window or blocked storage: the meter just fills from empty
    }
  }, [key]);
  useEffect(() => {
    if (value === null) return;
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      /* ignore */
    }
  }, [key, value]);
  return previous;
}
