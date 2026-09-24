"use client";
/**
 * Cookie consent — the DEVICE layer (Cookies board 11.1–11.4, ConsentMap, note n25).
 * Mounted once in the root layout. Renders:
 *   - the first-layer banner (a bottom card, never full screen) while no choice exists;
 *   - the Preference Centre sheet (opened by `openCookieSettings()` from anywhere);
 *   - the IAB TCF "Partners & purposes" sheet for EEA/UK/CH (a demo simulation).
 *
 * Rules: "Reject all" and "Accept all" are identical secondary buttons, side by side,
 * and "Manage choices" has the same weight. Nothing optional runs before a choice —
 * and in Phase 1 nothing optional exists at all (no analytics, ad or marketing code is
 * shipped), so the choice is recorded and logged for Phase 2 code to honour.
 * Every change goes through actions.setCookieConsent (timestamp, policy version,
 * region and UI variant).
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Cookie } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { toast } from "@/components/ui/Toast";
import { spring, useCalmMotion } from "@/lib/motion";
import { cn } from "@/lib/cn";
import { useHydrated, useStore, type State } from "@/lib/store";
import { ALL, NONE, choicesOf, type Choices } from "./model";
import { COOKIE_SETTINGS_EVENT } from "./openCookieSettings";
import { PartnersSheet } from "./PartnersSheet";
import { PreferenceIntro, PreferenceList } from "./PreferenceCentre";
import { saveCookieChoice } from "./save";
import { useConsentRegion } from "./useConsentRegion";

const selConsent = (s: State) => s.cookieConsent;

export function ConsentBanner() {
  const hydrated = useHydrated();
  const consent = useStore(selConsent);
  const region = useConsentRegion();
  const path = usePathname() ?? "/";
  const calm = useCalmMotion();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [partnersOpen, setPartnersOpen] = useState<false | "purposes" | "legit" | "vendors">(false);
  const [draft, setDraft] = useState<Choices>(NONE);
  const card = useRef<HTMLDivElement>(null);

  const openPrefs = useCallback(() => {
    setDraft(choicesOf(consent));
    setPrefsOpen(true);
  }, [consent]);

  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault(); // tells the caller the sheet is handling it (no /cookie-settings fallback)
      openPrefs();
    };
    window.addEventListener(COOKIE_SETTINGS_EVENT, on);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, on);
  }, [openPrefs]);

  const inApp = path.startsWith("/app");
  const onSettingsPage = path.startsWith("/cookie-settings");
  const showBanner = hydrated && consent === null && !onSettingsPage && !prefsOpen && !partnersOpen;

  // Keep the whole page reachable: reserve room under the content for the card.
  useEffect(() => {
    if (!showBanner || !card.current) return;
    const el = card.current;
    const apply = () => {
      document.documentElement.style.setProperty("--pv-consent-h", `${el.offsetHeight + 24}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    const prev = document.body.style.paddingBottom;
    document.body.style.paddingBottom = "var(--pv-consent-h)";
    return () => {
      ro.disconnect();
      document.body.style.paddingBottom = prev;
      document.documentElement.style.removeProperty("--pv-consent-h");
    };
  }, [showBanner]);

  const decide = (choices: Choices) => {
    saveCookieChoice(choices, region, region === "tcf" ? "tcf-banner" : "banner", consent?.objections ?? []);
    toast(choices.analytics ? "Saved. You can change this anytime in Cookie settings." : "Saved. Only strictly necessary storage is used.");
  };

  const tcf = region === "tcf";

  return (
    <>
      {showBanner && (
        <motion.div
          ref={card}
          role="region"
          aria-label="Cookie choices"
          initial={calm ? { opacity: 0 } : { opacity: 0, y: 40 }}
          animate={calm ? { opacity: 1 } : { opacity: 1, y: 0 }}
          transition={calm ? { duration: 0.12 } : spring.sheet}
          className={cn(
            "fixed inset-x-2.5 z-[70] flex flex-col gap-3.5 rounded-[26px] bg-surface p-5 shadow-3",
            "md:inset-x-auto md:w-[440px]",
            // Never over a primary action: public pages keep their CTAs on the left, so the card
            // sits bottom-right; in the app the Ask pill is bottom-right, so it sits by the sidebar.
            inApp
              ? "bottom-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom)+10px)] md:left-6 lg:bottom-6 lg:left-[calc(var(--pv-sidebar-w)+24px)]"
              : "bottom-[calc(env(safe-area-inset-bottom)+12px)] md:bottom-6 md:right-6",
          )}
        >
          <div className="flex items-center gap-2.5">
            <Cookie aria-hidden strokeWidth={1.8} className="size-[22px] text-accent-soft-ink" />
            <h2 className="text-[18px] font-bold leading-6 text-ink">{tcf ? "We value your privacy" : "Your cookie choices"}</h2>
          </div>
          {tcf ? (
            <p className="text-[14px] leading-5 text-ink-2">
              We and our{" "}
              <button type="button" onClick={() => setPartnersOpen("vendors")} className="font-medium text-accent-soft-ink underline underline-offset-[3px]">
                142 partners
              </button>{" "}
              store and access information on your device, such as cookies, and process personal data like identifiers and browsing data. This is for personalised ads and content, ad and
              content measurement, audience research and service development. You can change your mind anytime in Cookie settings.
            </p>
          ) : (
            <p className="text-[14px] leading-5 text-ink-2">
              We use essential cookies to run Providia. With your OK, we also use analytics to improve it and ads on public articles to keep it free. Nothing optional runs until you
              choose.
            </p>
          )}
          {/* Identical secondary buttons, side by side; Manage has the same weight (n25). */}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" size="md" className="h-12 rounded-md text-[17px]" onClick={() => decide(NONE)}>
              Reject all
            </Button>
            <Button variant="secondary" size="md" className="h-12 rounded-md text-[17px]" onClick={() => decide(ALL)}>
              Accept all
            </Button>
          </div>
          <Button variant="secondary" size="md" className="h-12 rounded-md text-[17px]" onClick={() => (tcf ? setPartnersOpen("purposes") : openPrefs())}>
            Manage choices
          </Button>
          {tcf ? (
            <p className="text-[12px] leading-4 text-ink-3">
              Consent managed by a Google-certified CMP · IAB TCF v2.2 <span className="whitespace-nowrap">(demo simulation, no real CMP loaded)</span>
            </p>
          ) : (
            <p className="text-[12px] leading-4 text-ink-3">
              <Link href="/cookies" className="underline underline-offset-2 hover:text-ink-2">
                Cookie Policy
              </Link>
            </p>
          )}
        </motion.div>
      )}

      <Sheet
        open={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        title="Cookie settings"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="md"
              className="h-12 rounded-md text-[17px]"
              onClick={() => {
                saveCookieChoice(NONE, region, consent ? "settings" : "preference-centre", consent?.objections ?? []);
                setPrefsOpen(false);
                toast("Saved. Only strictly necessary storage is used.");
              }}
            >
              Reject all
            </Button>
            <Button
              size="md"
              className="h-12 rounded-md text-[17px]"
              onClick={() => {
                saveCookieChoice(draft, region, consent ? "settings" : "preference-centre", consent?.objections ?? []);
                setPrefsOpen(false);
                toast("Your choices are saved.");
              }}
            >
              Save choices
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <PreferenceIntro current={consent} />
          <PreferenceList value={draft} onChange={setDraft} />
          {tcf && (
            <button
              type="button"
              onClick={() => {
                setPrefsOpen(false);
                setPartnersOpen("legit");
              }}
              className="text-[15px] font-semibold text-accent-soft-ink underline underline-offset-[3px]"
            >
              Partners & purposes
            </button>
          )}
        </div>
      </Sheet>

      <PartnersSheet
        open={partnersOpen !== false}
        initialTab={partnersOpen === false ? "purposes" : partnersOpen}
        onClose={() => setPartnersOpen(false)}
        consent={consent}
      />
    </>
  );
}
