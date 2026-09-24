"use client";
import { useEffect } from "react";
import { useStore, type State } from "@/lib/store";

const sel = (s: State) => s.settings;

/** Keeps <html> attributes in sync with settings (theme, motion, haptics, text size) and the theme-color meta. */
export function PrefsSync() {
  const settings = useStore(sel);
  useEffect(() => {
    const r = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = settings.theme === "dark" || (settings.theme === "system" && mq.matches);
      r.dataset.theme = dark ? "dark" : "light";
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#0a0b0d" : "#f6f6f3"));
    };
    apply();
    if (settings.motion === "reduce") r.dataset.motion = "reduce";
    else delete r.dataset.motion;
    if (!settings.haptics) r.dataset.haptics = "off";
    else delete r.dataset.haptics;
    r.style.fontSize = settings.textScale === 1 ? "" : `${settings.textScale * 100}%`;
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings]);
  return null;
}
