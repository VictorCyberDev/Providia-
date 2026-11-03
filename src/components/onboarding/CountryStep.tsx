"use client";
import { useMemo, useState } from "react";
import { AuthPage } from "@/components/auth/AuthPage";
import { POPULAR, allCountries } from "@/components/auth/countries";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Field";
import type { Frame } from "./Documents";

/**
 * "Where are you currently studying?" The education country decides grading terms, exams and documents. It is asked
 * explicitly: the sign-up phone-country chip is not a statement about where someone studies. A detected hint only preselects.
 */
export function CountryStep({ frame, suggestion, onSave }: { frame: Frame; suggestion: string; onSave: (code: string) => void }) {
  const [v, setV] = useState(suggestion);
  const options = useMemo(() => {
    const all = allCountries();
    const pop = POPULAR.map((c) => all.find((x) => x.code === c)).filter((x): x is NonNullable<typeof x> => Boolean(x));
    return [...pop, ...all.filter((c) => !POPULAR.includes(c.code))];
  }, []);
  return (
    <AuthPage
      back={frame.back}
      progress={frame.progress}
      title="Where are you currently studying?"
      subtitle="This tells Providia which education system, exams and documents to think about. Where you live or travel does not change it."
      footer={
        <Button block disabled={!v} onClick={() => v && onSave(v)} data-testid="step-continue">
          Continue
        </Button>
      }
    >
      <SelectField label="Country of your school or university" value={v} onChange={(e) => setV(e.target.value)} hint={suggestion ? "We preselected a guess. Change it if it is wrong." : undefined}>
        <option value="">Choose a country</option>
        {options.map((c) => (
          <option key={c.code} value={c.code}>{c.name}</option>
        ))}
      </SelectField>
    </AuthPage>
  );
}
