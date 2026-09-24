"use client";
import { useCallback, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let hint: string | null = null;
let snapshot = { canPrompt: false, installed: false, hint: null as string | null };
const subs = new Set<() => void>();
const emit = () => {
  snapshot = { canPrompt: !!deferred, installed, hint };
  subs.forEach((s) => s());
};

if (typeof window !== "undefined") {
  installed = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  snapshot = { canPrompt: false, installed, hint };
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    emit();
  });
}

const SERVER = { canPrompt: false, installed: false, hint: null };

/** Install prompt pattern: capture beforeinstallprompt, offer it on user gesture; iOS gets instructions. */
export function useInstallPrompt() {
  const snap = useSyncExternalStore(
    (l) => {
      subs.add(l);
      return () => subs.delete(l);
    },
    () => snapshot,
    () => SERVER,
  );
  const prompt = useCallback(async () => {
    if (installed) return "installed" as const;
    if (deferred) {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null;
      emit();
      return outcome;
    }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    hint = ios
      ? "On iPhone: tap the Share button in Safari, then “Add to Home Screen”."
      : "Open your browser menu and choose “Install app” or “Add to Home screen”.";
    emit();
    return "hint" as const;
  }, []);
  return { ...snap, prompt };
}
