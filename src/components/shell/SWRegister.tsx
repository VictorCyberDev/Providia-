"use client";
import { useEffect } from "react";
import { toast } from "@/components/ui/Toast";
import { useStore, type State } from "@/lib/store";

const selSaved = (s: State) => s.saved;

function enabled() {
  return "serviceWorker" in navigator && (process.env.NODE_ENV === "production" || location.search.includes("sw=1"));
}

/**
 * Registers the hand-written service worker (public/sw.js) in production builds
 * (or any build with ?sw=1), shows an update toast when a new version is waiting,
 * and keeps saved scholarships cached for offline reading.
 *
 * The deployment id is part of the script URL. Providia can rebuild the same Git
 * SHA when opportunity content changes, so a commit SHA alone is not a safe cache
 * version. A Vercel deployment id is unique for every build.
 */
export function SWRegister({ deploymentId }: { deploymentId: string }) {
  const saved = useStore(selSaved);

  useEffect(() => {
    if (!enabled()) return;
    let reloading = false;
    const onControllerChange = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    const promptUpdate = (reg: ServiceWorkerRegistration) => {
      if (!reg.waiting || !navigator.serviceWorker.controller) return;
      toast("A new version is ready", {
        tone: "info",
        duration: 60_000,
        action: {
          label: "Reload",
          onClick: () => {
            navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
            reg.waiting?.postMessage({ type: "SKIP_WAITING" });
          },
        },
      });
    };

    const register = () => {
      const version = encodeURIComponent(deploymentId || "dev");
      return navigator.serviceWorker
        .register(`/sw.js?v=${version}`, { scope: "/", updateViaCache: "none" })
        .then((reg) => {
          promptUpdate(reg);
          reg.addEventListener("updatefound", () => {
            const sw = reg.installing;
            sw?.addEventListener("statechange", () => {
              if (sw.state === "installed") promptUpdate(reg);
            });
          });
          // Check for updates when the app comes back to the foreground.
          const onVisible = () => document.visibilityState === "visible" && reg.update().catch(() => {});
          document.addEventListener("visibilitychange", onVisible);
        })
        .catch(() => {});
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, [deploymentId]);

  // Keep saved scholarships readable offline (dedicated "pv-saved" cache in sw.js).
  useEffect(() => {
    if (!enabled() || !saved.length) return;
    navigator.serviceWorker.ready
      .then((reg) => reg.active?.postMessage({ type: "CACHE_URLS", urls: saved.flatMap((slug) => [`/app/s/${slug}`, `/s/${slug}`]) }))
      .catch(() => {});
  }, [saved]);

  return null;
}
