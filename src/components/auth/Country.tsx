"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Loader2, MapPin, Search } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { services } from "@/services";
import { POPULAR, countryOption, searchCountries, type CountryOption } from "./countries";
import { setDraft, useDraft } from "./signupDraft";

export type CountryStatus = "detecting" | "ready" | "failed";

let detection: Promise<string | null> | null = null;
/** One lookup per page load. The IP itself never reaches this code — only the 2-letter country. */
function detectOnce(): Promise<string | null> {
  detection ??= Promise.all([services.geo.country(), new Promise((r) => setTimeout(r, 900))]).then(([g]) => g.country);
  return detection;
}

/** Country for the sign-up draft: detected once, confirmed or changed by the person. */
export function useSignupCountry() {
  const draft = useDraft();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (draft.phoneCountry || draft.country) {
      // Older drafts only had `country`; it was the phone country.
      if (!draft.phoneCountry) setDraft({ phoneCountry: draft.country });
      return;
    }
    let live = true;
    detectOnce().then((c) => {
      if (!live) return;
      // The same detected hint prefills BOTH, but they are separate facts from here on.
      if (c && countryOption(c)) setDraft({ phoneCountry: c, country: c, countrySource: "ip" });
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [draft.country, draft.phoneCountry]);
  const phone = draft.phoneCountry || draft.country;
  const status: CountryStatus = phone ? "ready" : failed ? "failed" : "detecting";
  // Changing the dialling country must NOT change the education-country suggestion.
  return { status, code: phone, source: draft.countrySource, set: (code: string) => setDraft({ phoneCountry: code }) };
}

/** "We detected Nigeria · Change" chip (2.1 / 2.2 / 2.6). */
export function CountryChip({ status, code, source, onChange }: { status: CountryStatus; code: string; source: "ip" | "manual"; onChange: () => void }) {
  const c = countryOption(code);
  if (status === "detecting") {
    return (
      <div className="flex flex-col gap-2">
        <div role="status" className="inline-flex h-9 items-center gap-2 self-start rounded-full bg-surface pl-3 pr-4 text-sm text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)]">
          <Loader2 aria-hidden className="size-4 animate-spin text-accent" strokeWidth={1.8} />
          Finding your country…
        </div>
        <p className="text-[13px] leading-[18px] text-ink-3">We look up your country from your IP address once so the form is ready for you. We don’t store the IP.</p>
      </div>
    );
  }
  if (status === "failed" || !c) {
    return (
      <div className="flex flex-col gap-2">
        <div className="inline-flex h-9 items-center gap-2 self-start rounded-full bg-surface pl-3 pr-1.5 text-sm text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)]">
          <MapPin aria-hidden className="size-4" strokeWidth={1.8} />
          <span>We couldn’t confirm your country</span>
          <button type="button" onClick={onChange} className="h-7 rounded-full bg-accent-soft px-2.5 text-[13px] font-[650] text-accent-soft-ink" data-testid="country-change">
            Choose
          </button>
        </div>
        <p className="text-[13px] leading-[18px] text-ink-3">That’s common on a VPN. Pick where you’re studying from so we can set your phone code.</p>
      </div>
    );
  }
  return (
    <div className="inline-flex h-9 max-w-full items-center gap-2 self-start rounded-full bg-surface pl-3 pr-1.5 text-sm text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)]">
      <MapPin aria-hidden className="size-4 shrink-0" strokeWidth={1.8} />
      <span className="truncate">
        {source === "ip" ? "We detected " : "Studying from "}
        <b className="font-semibold text-ink">{c.name}</b>
      </span>
      <button type="button" onClick={onChange} aria-label={`Change country, currently ${c.name}`} className="h-7 shrink-0 rounded-full bg-accent-soft px-2.5 text-[13px] font-[650] text-accent-soft-ink" data-testid="country-change">
        Change
      </button>
    </div>
  );
}

/** Manual country sheet with search and dial codes (2.6). Popular countries first. */
export function CountrySheet({ open, onClose, value, onPick, failed }: { open: boolean; onClose: () => void; value: string; onPick: (c: CountryOption) => void; failed?: boolean }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => searchCountries(q), [q]);
  const popular = useMemo(() => POPULAR.map((c) => countryOption(c)).filter((c): c is CountryOption => !!c), []);
  const pick = (c: CountryOption) => {
    haptic("select");
    onPick(c);
    setQ("");
    onClose();
  };
  const row = (c: CountryOption) => (
    <li key={c.code}>
      <button
        type="button"
        onClick={() => pick(c)}
        aria-current={c.code === value ? "true" : undefined}
        className="flex min-h-[52px] w-full items-center gap-3 rounded-md px-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-3"
      >
        <span aria-hidden className="w-7 text-center text-xl leading-none">
          {c.flag}
        </span>
        <span className="flex-1 text-base text-ink">{c.name}</span>
        <span className="tabular text-[15px] text-ink-3">{c.dial}</span>
        <Check aria-hidden className={cn("size-5 text-accent", c.code === value ? "opacity-100" : "opacity-0")} strokeWidth={2} />
      </button>
    </li>
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Where are you studying from?"
      description={failed ? "We couldn’t confirm your country. That’s common on a VPN. Pick it below." : "This sets your phone code and which scholarships we show first."}
    >
      <div className="sticky top-0 z-10 -mx-5 bg-surface px-5 pb-3 pt-1">
        <TextField label="Search countries" hideLabel placeholder="Search countries" value={q} onChange={(e) => setQ(e.target.value)} leading={<Search className="size-5" strokeWidth={1.8} />} autoComplete="off" type="search" />
      </div>
      {!q && (
        <>
          <h3 className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">Popular</h3>
          <ul className="-mx-2 mb-3">
            {popular.map(row)}
          </ul>
          <h3 className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">All countries</h3>
        </>
      )}
      {results.length ? (
        <ul className="-mx-2">
          {results.map(row)}
        </ul>
      ) : (
        <p className="px-3 py-6 text-center text-[15px] text-ink-3">No country matches “{q}”. Try its English name or dial code.</p>
      )}
    </Sheet>
  );
}
