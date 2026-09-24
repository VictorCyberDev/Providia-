"use client";
/**
 * IAB TCF v2.2 "Partners & purposes" (Cookies board 11.4) — DEMO SIMULATION.
 * No real CMP, TC string or Global Vendor List is loaded; the partner counts are
 * the design's illustrative numbers. Objections are stored on the cookie consent
 * record (`objections`) and logged like every other change.
 */
import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Sheet } from "@/components/ui/Sheet";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";
import type { CookieConsent } from "@/lib/store";
import { NONE, TCF_LI_PURPOSES, TCF_PARTNER_COUNT, TCF_PURPOSES, choicesOf, type Choices } from "./model";
import { saveCookieChoice } from "./save";

type Tab = "purposes" | "legit" | "vendors";

export function PartnersSheet({ open, initialTab, onClose, consent }: { open: boolean; initialTab: Tab; onClose: () => void; consent: CookieConsent | null }) {
  return (
    <Sheet open={open} onClose={onClose} title="Partners & purposes" size="md">
      {/* Remount per open so the draft always starts from what is saved. */}
      {open && <PartnersBody key={initialTab} initialTab={initialTab} consent={consent} onDone={onClose} />}
    </Sheet>
  );
}

function PartnersBody({ initialTab, consent, onDone }: { initialTab: Tab; consent: CookieConsent | null; onDone: () => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [choices, setChoices] = useState<Choices>(consent ? choicesOf(consent) : NONE);
  const [objections, setObjections] = useState<string[]>(consent?.objections ?? []);

  const toggleObjection = (id: string) => setObjections((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
  const allObjected = TCF_LI_PURPOSES.every((p) => objections.includes(p.id));

  const save = () => {
    saveCookieChoice(choices, "tcf", consent ? "settings" : "tcf-banner", objections);
    toast("Your choices are saved.");
    onDone();
  };

  return (
    <div className="space-y-4 pb-2">
      <Segmented<Tab>
        label="Show"
        value={tab}
        onChange={setTab}
        className="flex w-full [&_button]:whitespace-nowrap [&_button]:px-2"
        options={[
          { value: "purposes", label: "Purposes" },
          { value: "legit", label: "Legit. interest" },
          { value: "vendors", label: "Vendors" },
        ]}
      />

      {tab === "purposes" && (
        <>
          <p className="text-[14px] leading-5 text-ink-2">These purposes need your consent. Everything starts off.</p>
          <div className="overflow-hidden rounded-lg bg-surface shadow-1 ring-1 ring-line [&>*+*]:hairline-t">
            <div className="flex min-h-14 items-start gap-4 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-ink">Store and access information on a device</p>
                <p className="mt-0.5 text-[13px] leading-[18px] text-ink-3">Only what’s strictly necessary until you choose.</p>
              </div>
              <span className="text-[12px] font-semibold text-ink-3">Required</span>
            </div>
            {TCF_PURPOSES.map((p) => (
              <Switch key={p.id} label={p.label} description={p.description} checked={choices[p.maps]} onChange={(on) => setChoices((c) => ({ ...c, [p.maps]: on }))} />
            ))}
          </div>
        </>
      )}

      {tab === "legit" && (
        <>
          <p className="text-[14px] leading-5 text-ink-2">Some partners rely on “legitimate interest” instead of consent. You can object to any of them.</p>
          <ul className="overflow-hidden rounded-lg bg-surface shadow-1 ring-1 ring-line [&>*+*]:hairline-t">
            {TCF_LI_PURPOSES.map((p) => {
              const on = objections.includes(p.id);
              return (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3.5">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-semibold text-ink">{p.label}</span>
                    <button type="button" onClick={() => setTab("vendors")} className="self-start text-[13px] text-accent-soft-ink underline underline-offset-2">
                      {p.partners} partners
                    </button>
                  </span>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleObjection(p.id)}
                    className={cn(
                      "inline-flex h-11 min-w-[104px] items-center justify-center gap-1.5 rounded-sm px-3.5 text-[14px] font-[650] transition-colors active:scale-[0.97]",
                      on ? "bg-ink text-ink-inverse" : "bg-surface-2 text-ink hover:bg-surface-3",
                    )}
                  >
                    {on && <Check aria-hidden className="size-4" />}
                    {on ? "Objected" : "Object"}
                  </button>
                </li>
              );
            })}
          </ul>
          <Button
            variant="secondary"
            block
            onClick={() => setObjections(allObjected ? [] : TCF_LI_PURPOSES.map((p) => p.id))}
          >
            {allObjected ? "Withdraw all objections" : "Object to all"}
          </Button>
        </>
      )}

      {tab === "vendors" && (
        <>
          <p className="text-[14px] leading-5 text-ink-2">
            {TCF_PARTNER_COUNT} partners in the production vendor list. In this demo no vendor code is loaded and no data leaves your browser, so the list below is a placeholder.
          </p>
          <ul className="overflow-hidden rounded-lg bg-surface shadow-1 ring-1 ring-line [&>*+*]:hairline-t">
            {["[Ad partner 1]", "[Ad partner 2]", "[Measurement partner]", "[Audience research partner]"].map((v) => (
              <li key={v} className="flex items-center justify-between gap-3 px-4 py-3.5">
                <span className="text-[15px] font-semibold text-ink">{v}</span>
                <span className="text-[13px] text-ink-3">Consent · Legit. interest</span>
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="text-[12px] leading-4 text-ink-3">Consent managed by a Google-certified CMP · IAB TCF v2.2. Demo simulation: no real CMP or TC string.</p>
      <Button block onClick={save}>
        Save choices
      </Button>
    </div>
  );
}
