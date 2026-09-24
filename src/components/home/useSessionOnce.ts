"use client";
import { useEffect, useState } from "react";

/**
 * True on the first mount of `key` in this browser session, false afterwards.
 * Used for "once per session" motion (ring fill) and the first-load skeleton.
 * Only call from components that render after hydration (all /app pages do).
 */
export function useSessionOnce(key: string): boolean {
  const [first] = useState(() => {
    try {
      return typeof window !== "undefined" && !window.sessionStorage.getItem(`pv:once:${key}`);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.sessionStorage.setItem(`pv:once:${key}`, "1");
    } catch {
      /* private mode */
    }
  }, [key]);
  return first;
}

/** Shows a skeleton for `ms` the first time a view opens this session (simulated fetch in demo mode). */
export function useFirstLoad(key: string, ms = 450): boolean {
  const first = useSessionOnce(`load:${key}`);
  const [loading, setLoading] = useState(first);
  useEffect(() => {
    if (!first) return;
    const t = setTimeout(() => setLoading(false), ms);
    return () => clearTimeout(t);
  }, [first, ms]);
  return loading;
}
