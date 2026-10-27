"use client";
import { useMemo, useState } from "react";
import { Check, MapPin, Search } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/Field";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { countryOption, searchCountries, type CountryOption } from "./countries";
import { setDraft, useDraft } from "./signupDraft";

export type CountryStatus = "detecting" | "ready" | "failed";

/**
 * Signup never turns network/device signals into identity. A country exists only after the person chooses one.
 * The compatibility `country` field is used for phone calling-code/study-context setup, not citizenship or residence.
 */
export function useSignupCountry() {
  const draft = useDraft();
  const status: CountryStatus = draft.country ? "ready" : "failed";
  return { status, code: draft.country, source: "manual" as const, set: (code: string) => setDraft({ country: code, countrySource: "manual" }) };
}

/** Explicit study/phone context chip. No IP detection and no inferred home market. */
export function CountryChip({ status, code, onChange }: { status: CountryStatus; code: string; source: "ip" | "manual"; onChange: () => void }) {
  const c = countryOption(code);
  if (status !== "ready" || !c) {
    return (
      <div className="flex flex-col gap-2">
        <div className="inline-flex min-h-9 items-center gap-2 self-start rounded-full bg-surface py-1 pl-3 pr-1.5 text-sm text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)]">
          <MapPin aria-hidden className="size-4" strokeWidth={1.8} />
          <span>No country selected</span>
          <button type="button" onClick={onChange} className="h-7 rounded-full bg-accent-soft px-2.5 text-[13px] font-[650] text-accent-soft-ink" data-testid="country-change">
            Choose
          </button>
        </div>
        <p className="text-[13px] leading-[18px] text-ink-3">Choose a study/phone context only if useful. Providia does not infer nationality or citizenship from your network.</p>
      </div>
    );
  }
  return (
    <div className="inline-flex h-9 max-w-full items-center gap-2 self-start rounded-full bg-surface pl-3 pr-1.5 text-sm text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)]">
      <MapPin aria-hidden className="size-4 shrink-0" strokeWidth={1.8} />
      <span className="truncate">Study/phone context: <b className="font-semibold text-ink">{c.name}</b></span>
      <button type="button" onClick={onChange} aria-label={`Change country context, currently ${c.name}`} className="h-7 shrink-0 rounded-full bg-accent-soft px-2.5 text-[13px] font-[650] text-accent-soft-ink" data-testid="country-change">
        Change
      </button>
    </div>
  );
}

/** Manual country sheet with a complete alphabetical country/calling-code list. */
export function CountrySheet({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: string; onPick: (c: CountryOption) => void; failed?: boolean }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => searchCountries(q), [q]);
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
        <span aria-hidden className="w-7 text-center text-xl leading-none">{c.flag}</span>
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
      title="Choose country context"
      description="Used for this phone calling code and study-context setup. It is not treated as nationality, citizenship or legal residence."
    >
      <div className="sticky top-0 z-10 -mx-5 bg-surface px-5 pb-3 pt-1">
        <TextField label="Search countries" hideLabel placeholder="Search countries or dial code" value={q} onChange={(e) => setQ(e.target.value)} leading={<Search className="size-5" strokeWidth={1.8} />} autoComplete="off" type="search" />
      </div>
      {!q && <h3 className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">All countries</h3>}
      {results.length ? (
        <ul className="-mx-2">{results.map(row)}</ul>
      ) : (
        <p className="px-3 py-6 text-center text-[15px] text-ink-3">No country matches “{q}”. Try its English name or dial code.</p>
      )}
    </Sheet>
  );
}
