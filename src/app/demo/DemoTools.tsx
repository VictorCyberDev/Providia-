"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FlaskConical, RotateCcw, UserRound, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Wordmark } from "@/components/ui/Logo";
import { getState, replaceState, resetState, setState, type ThemePref } from "@/lib/store";
import { chideraState } from "@/lib/demoSeed";

/**
 * Demo control centre (also used by scripts/shot.mjs and the Playwright tests):
 *   /demo?seed=chidera|signedout&theme=light|dark&consent=none&go=/app
 */
export function DemoTools() {
  const params = useSearchParams();
  const router = useRouter();
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const seed = params.get("seed");
    const theme = params.get("theme") as ThemePref | null;
    const consent = params.get("consent");
    const go = params.get("go");
    if (!seed && !theme) return;
    const s = getState();
    const keep = { settings: { ...s.settings, ...(theme ? { theme } : {}) }, cookieConsent: s.cookieConsent, admin: s.admin };
    if (seed === "chidera" || seed === "chidera-plus") {
      const base = chideraState(keep);
      replaceState(seed === "chidera-plus" ? { ...base, plan: { ...base.plan, tier: "plus", renewsAt: Date.UTC(2026, 9, 24) } } : base);
    }
    else if (seed === "signedout") {
      resetState();
      setState((x) => ({ ...x, seenColdOpen: true, settings: keep.settings }));
    } else if (theme) setState((x) => ({ ...x, settings: keep.settings }));
    if (consent !== "none" && seed) {
      setState((x) => ({
        ...x,
        cookieConsent: x.cookieConsent ?? { version: "v1.1", decidedAt: Date.now(), region: "default", variant: "banner", analytics: false, personalisation: false, advertising: false, marketing: false, objections: [] },
      }));
    }
    if (consent === "none") setState((x) => ({ ...x, cookieConsent: null }));
    document.documentElement.dataset.demoReady = "1";
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot status after applying URL params
    setDone(seed ?? "theme");
    if (go) router.replace(go);
  }, [params, router]);

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-5 py-16" data-ready={done ? "1" : undefined}>
      <Wordmark />
      <div>
        <h1 className="text-[28px] font-[720] leading-tight tracking-[-0.03em]">Demo tools</h1>
        <p className="mt-2 text-[15px] leading-6 text-ink-3">
          This is a demo build. Everything is sample data and stays in this browser. Use these shortcuts to explore without signing up.
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <Button
          icon={<UserRound />}
          onClick={() => {
            const s = getState();
            replaceState(chideraState({ settings: s.settings, cookieConsent: s.cookieConsent, admin: s.admin }));
            router.push("/app");
          }}
        >
          Explore as Chidera (sample)
        </Button>
        <Button
          variant="soft"
          icon={<UserRound />}
          onClick={() => {
            const s = getState();
            const base = chideraState({ settings: s.settings, cookieConsent: s.cookieConsent, admin: s.admin });
            replaceState({
              ...base,
              plan: { ...base.plan, tier: "plus", renewsAt: Date.UTC(2026, 9, 24), receipts: [{ id: "PV-2026-000412", at: Date.UTC(2026, 8, 24), amount: "₦[PRICE]", method: "Card •••• 4821" }] },
            });
            router.push("/app/letters/let_okeke");
          }}
        >
          Explore as Chidera on Plus (letters)
        </Button>
        <Button variant="secondary" icon={<ArrowRight />} href="/signup">
          Sign up as yourself
        </Button>
        <Button
          variant="text"
          icon={<RotateCcw />}
          onClick={() => {
            resetState();
            setDone("reset");
          }}
        >
          Reset demo data on this device
        </Button>
        <Button variant="text" icon={<FlaskConical />} href="/admin">
          Admin (email-quota and maintenance toggles)
        </Button>
      </div>
      {done && (
        <p role="status" className="text-sm text-ink-3">
          {done === "reset" ? "Demo data cleared." : "Applied."}
        </p>
      )}
    </main>
  );
}
