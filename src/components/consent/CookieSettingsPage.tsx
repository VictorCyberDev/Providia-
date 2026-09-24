"use client";
/** /cookie-settings — the Preference Centre as a page (Cookies board 11.2). */
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/States";
import { formatDate } from "@/lib/format";
import { useHydrated, useStore, type State } from "@/lib/store";
import { NONE, choicesOf, type Choices } from "./model";
import { PartnersSheet } from "./PartnersSheet";
import { PreferenceIntro, PreferenceList } from "./PreferenceCentre";
import { saveCookieChoice } from "./save";
import { useConsentRegion } from "./useConsentRegion";

const selConsent = (s: State) => s.cookieConsent;
const selLog = (s: State) => s.consentLog;

export function CookieSettingsPage() {
  const hydrated = useHydrated();
  if (!hydrated) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-[380px] w-full rounded-lg" />
      </div>
    );
  }
  return <Panel />;
}

function Panel() {
  const consent = useStore(selConsent);
  const log = useStore(selLog);
  const region = useConsentRegion();
  const [draft, setDraft] = useState<Choices>(choicesOf(consent));
  const [partners, setPartners] = useState(false);
  const history = log.filter((e) => e.layer === "cookie").slice(0, 8);

  const save = (c: Choices) => {
    saveCookieChoice(c, region, "settings", consent?.objections ?? []);
    setDraft(c);
    toast(c === NONE ? "Saved. Only strictly necessary storage is used." : "Your choices are saved.");
  };

  return (
    <div className="space-y-5">
      <PreferenceIntro current={consent} />
      <PreferenceList value={draft} onChange={setDraft} />
      {region === "tcf" && (
        <button type="button" onClick={() => setPartners(true)} className="text-[15px] font-semibold text-accent-soft-ink underline underline-offset-[3px]">
          Partners & purposes (IAB TCF, demo simulation)
        </button>
      )}
      <div className="sticky bottom-0 -mx-5 grid grid-cols-2 gap-2 px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 glass hairline-t sm:static sm:mx-0 sm:bg-transparent sm:px-0 sm:shadow-none sm:[backdrop-filter:none]">
        <Button variant="secondary" size="md" className="h-12 rounded-md text-[17px]" onClick={() => save(NONE)}>
          Reject all
        </Button>
        <Button size="md" className="h-12 rounded-md text-[17px]" onClick={() => save(draft)}>
          Save choices
        </Button>
      </div>
      {history.length > 0 && (
        <details className="rounded-md bg-surface px-4 shadow-1">
          <summary className="flex h-[52px] cursor-pointer items-center text-[15px] font-semibold">Your recent changes on this device</summary>
          <ul className="pb-3 text-[13px] leading-5 text-ink-3">
            {history.map((e, i) => (
              <li key={i} className="flex justify-between gap-3 py-1">
                <span className="capitalize text-ink-2">
                  {e.key} · {e.action}
                </span>
                <span className="tabular">
                  {formatDate(new Date(e.at).toISOString().slice(0, 10))} · {e.version} · {e.variant}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <PartnersSheet open={partners} initialTab="purposes" onClose={() => setPartners(false)} consent={consent} />
    </div>
  );
}
