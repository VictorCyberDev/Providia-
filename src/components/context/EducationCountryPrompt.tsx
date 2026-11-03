"use client";
import { useState } from "react";
import { countryName } from "@/data";
import { Button } from "@/components/ui/Button";
import { allCountries } from "@/components/auth/countries";
import { educationCountryNeedsConfirmation, applyUserCorrection } from "@/lib/profile-context";
import { setState, useStore, type State } from "@/lib/store";
import { trackProduct } from "@/lib/product-events";

const selProfile = (s: State) => s.profile;

/**
 * One lightweight question for accounts whose country is only a migration candidate or an unconfirmed guess:
 * "We currently use Nigeria as your education country. Is that right?"  Yes / Change. No migration questionnaire.
 */
export function EducationCountryPrompt() {
  const profile = useStore(selProfile);
  const [changing, setChanging] = useState(false);
  const [value, setValue] = useState("");
  if (!educationCountryNeedsConfirmation(profile)) return null;

  const confirm = (code: string) => {
    setState((s) => ({ ...s, profile: applyUserCorrection(s.profile, "educationCountry", code) }));
    trackProduct("education_country_confirmed", { source: "prompt" });
  };

  return (
    <section aria-labelledby="edu-country-q" className="rounded-xl bg-surface-2 p-4" data-testid="education-country-prompt">
      <h2 id="edu-country-q" className="text-[15px] font-[650] text-ink">We currently use {countryName(profile.country)} as your education country. Is that right?</h2>
      <p className="mt-1 text-[14px] leading-5 text-ink-3">It decides which exams and grading terms we ask about. Where you live or travel does not change it.</p>
      {!changing ? (
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={() => confirm(profile.country)}>Yes</Button>
          <Button size="sm" variant="secondary" onClick={() => setChanging(true)}>Change</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="edu-country-select">Education country</label>
          <select id="edu-country-select" value={value} onChange={(e) => setValue(e.target.value)} className="min-h-11 rounded-md border border-line bg-surface px-3 text-[15px] text-ink">
            <option value="">Choose a country</option>
            {allCountries().map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
          <Button size="sm" disabled={!value} onClick={() => value && confirm(value)}>Save</Button>
        </div>
      )}
    </section>
  );
}
