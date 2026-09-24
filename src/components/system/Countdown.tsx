"use client";
import { useEffect, useState } from "react";

export function formatClock(ms: number, hours = false): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(Math.floor(total / 60))}:${pad(s)}`;
}

/** Ticks once a second until `until`. Returns remaining ms (null before mount, to avoid hydration mismatch). */
export function useCountdown(until: number | null): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (until === null) return;
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [until]);
  if (until === null || now === null) return null;
  return Math.max(0, until - now);
}
