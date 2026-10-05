"use client";
import { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { useInstallPrompt } from "@/lib/useInstallPrompt";
import { track } from "@/lib/analytics";

type Platform = "android" | "ios" | "inapp" | "desktop";

/** Which instructions to show. In-app browsers (Instagram, Facebook…) can't install, so they get "open in your browser". */
export function usePlatform(): Platform | null {
  const [p, setP] = useState<Platform | null>(null);
  useEffect(() => {
    const ua = navigator.userAgent;
    const next: Platform = /FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|Twitter/i.test(ua) ? "inapp" : /iphone|ipad|ipod/i.test(ua) ? "ios" : /android/i.test(ua) ? "android" : "desktop";
    const t = setTimeout(() => setP(next), 0);
    return () => clearTimeout(t);
  }, []);
  return p;
}

export function InstallSteps({ platform }: { platform: Platform }) {
  const steps: Record<Platform, string[]> = {
    android: ["Open providia.app in Chrome.", "Tap the ⋮ menu at the top right.", "Tap “Install app” (or “Add to Home screen”), then “Install”."],
    ios: ["Open providia.app in Safari.", "Tap the Share button (the square with an arrow, at the bottom).", "Scroll down and tap “Add to Home Screen”, then “Add”."],
    inapp: ["You’re in an app’s built-in browser, which can’t install apps.", "Tap ⋯ (or ⋮) and choose “Open in browser” (Chrome or Safari).", "Then come back to this page and tap Install."],
    desktop: ["Open providia.app in Chrome or Edge.", "Click the install icon at the right of the address bar.", "Click “Install”."],
  };
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-[15px] leading-[22px] text-ink-2">
      {steps[platform].map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}

/** One button: the browser's own install prompt where it exists (Android, desktop), otherwise the steps. */
export function InstallButton({ label = "Install the app", block = false }: { label?: string; block?: boolean }) {
  const { installed, canPrompt, prompt } = useInstallPrompt();
  const platform = usePlatform();
  const [showSteps, setShowSteps] = useState(false);
  if (installed) return <p className="text-[15px] font-medium text-accent-soft-ink">Providia is installed on this device. Open it from your home screen.</p>;
  return (
    <div className="flex flex-col gap-3">
      <Button
        block={block}
        icon={<Download />}
        onClick={async () => {
          if (canPrompt) {
            track("install_prompt");
            const r = await prompt();
            if (r === "accepted") track("install_app");
            if (r === "accepted") toast("Installing… Providia will appear on your home screen.");
            return;
          }
          setShowSteps(true);
        }}
      >
        {label}
      </Button>
      {showSteps && platform && (
        <div className="rounded-md bg-surface-2 p-4">
          <InstallSteps platform={platform} />
        </div>
      )}
    </div>
  );
}

const KEY = "pv:install:dismissed";

/** In-app card on Home: shown until installed or dismissed (comes back after 30 days). */
export function InstallCard() {
  const { installed } = useInstallPrompt();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    let dismissed = 0;
    try {
      dismissed = Number(localStorage.getItem(KEY) || 0);
    } catch {
      /* private mode */
    }
    const t = setTimeout(() => setHidden(Date.now() - dismissed < 30 * 86_400_000), 0);
    return () => clearTimeout(t);
  }, []);
  if (installed || hidden) return null;
  return (
    <section aria-label="Install the app" className="relative flex flex-col gap-3 rounded-xl bg-accent-soft p-5 sm:flex-row sm:items-center sm:gap-5">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-accent-soft-ink">
        <Smartphone className="size-[22px]" strokeWidth={1.8} />
      </span>
      <div className="min-w-0 flex-1 pr-8">
        <p className="text-[16px] font-[650] text-ink">Add Providia to your home screen</p>
        <p className="text-[14px] leading-5 text-ink-2">Opens like an app, full screen. Uses less data and keeps your saved scholarships offline.</p>
      </div>
      <div className="sm:w-48">
        <InstallButton label="Install" block />
      </div>
      <button
        type="button"
        aria-label="Not now"
        onClick={() => {
          try {
            localStorage.setItem(KEY, String(Date.now()));
          } catch {
            /* private mode */
          }
          setHidden(true);
        }}
        className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-ink-3 hover:bg-surface"
      >
        <X aria-hidden className="size-[18px]" strokeWidth={1.8} />
      </button>
    </section>
  );
}
