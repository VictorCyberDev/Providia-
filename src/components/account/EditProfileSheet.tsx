"use client";
import { useRef, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { PhoneField } from "@/components/auth/Fields";
import { formatPhoneInput, nationalOf, phoneError, toE164 } from "@/components/auth/validation";
import { toast } from "@/components/ui/Toast";
import { COUNTRY_NAMES, countryName } from "@/data";
import { getState, setState, type Level } from "@/lib/store";

/** Every country Providia has pricing or opportunity data for, A to Z by name. No country is the default. */
const COUNTRIES = Object.keys(COUNTRY_NAMES).filter((code) => code.length === 2).sort((a, b) => countryName(a).localeCompare(countryName(b)));

/** Edit name, phone (required, never verified), course, level and country. */
export function EditProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Edit profile" description="Change what we use to match you. Your email is in Security.">
      {open && <Form onDone={onClose} />}
    </Sheet>
  );
}

function Form({ onDone }: { onDone: () => void }) {
  const s = getState();
  const [name, setName] = useState(s.user?.fullName ?? "");
  const [country, setCountry] = useState(s.profile.country || "");
  const [nationalityCountry, setNationalityCountry] = useState(s.profile.nationalityCountry || "");
  const [phone, setPhone] = useState(nationalOf(s.profile.phone, s.profile.country));
  const [course, setCourse] = useState(s.profile.course);
  const [level, setLevel] = useState<Level | "">(s.profile.level);
  const [year, setYear] = useState(s.profile.yearOfStudy);
  const [why, setWhy] = useState(false);
  const countryRef = useRef<HTMLSelectElement>(null);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = "Add your full name as it appears on your documents.";
    const pErr = phoneError(phone, country);
    if (pErr) next.phone = pErr;
    setErrors(next);
    if (Object.keys(next).length) return;
    setState((st) => ({
      ...st,
      user: st.user ? { ...st.user, fullName: name.trim() } : st.user,
      profile: {
        ...st.profile,
        country,
        nationalityCountry,
        countrySource: country === st.profile.country ? st.profile.countrySource : "manual",
        phone: toE164(phone, country) ?? st.profile.phone,
        course: course.trim(),
        level,
        yearOfStudy: year.trim(),
      },
    }));
    toast("Profile saved");
    onDone();
  };

  return (
    <form onSubmit={save} className="space-y-5 pt-2" noValidate>
      <TextField label="Full name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={errors.name} data-autofocus />
      <SelectField ref={countryRef} label="Country of residence" value={country} onChange={(e) => setCountry(e.target.value)} hint="Used for local matches, currency, phone details and residency-based eligibility.">
        <option value="">Choose your country</option>
        {COUNTRIES.map((c) => (
          <option key={c} value={c}>
            {countryName(c)}
          </option>
        ))}
      </SelectField>
      <SelectField label="Nationality / citizenship" value={nationalityCountry} onChange={(e) => setNationalityCountry(e.target.value)} hint="Used for nationality-based scholarship eligibility. It can differ from your country of residence.">
        <option value="">Choose your nationality</option>
        {COUNTRIES.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
      </SelectField>
      <SelectField label="Nationality / citizenship" value={nationalityCountry} onChange={(e) => setNationalityCountry(e.target.value)} hint="Used for nationality-based scholarship eligibility. It can differ from your country of residence.">
        <option value="">Choose your nationality</option>
        {COUNTRIES.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
      </SelectField>
      <SelectField label="Nationality / citizenship" value={nationalityCountry} onChange={(e) => setNationalityCountry(e.target.value)} hint="Used for nationality-based scholarship eligibility. It can differ from your country of residence.">
        <option value="">Choose your nationality</option>
        {COUNTRIES.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
      </SelectField>
      <div className="space-y-2">
        <PhoneField
          value={phone}
          onChange={(v) => setPhone(formatPhoneInput(v, country))}
          country={country}
          onPickCountry={() => countryRef.current?.focus()}
          error={errors.phone}
          onWhy={() => setWhy((v) => !v)}
        />
        {why && (
          <p className="rounded-[14px] bg-surface-2 px-3.5 py-3 text-sm leading-5 text-ink-2">
            Scholarship offices sometimes call shortlisted students. We don’t verify the number, never use it to log in, and never send SMS or WhatsApp. Login codes only ever go to your email.
          </p>
        )}
      </div>
      <TextField label="Course" value={course} onChange={(e) => setCourse(e.target.value)} placeholder="e.g. Electrical & Electronic Engineering" />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField label="Education level" value={level} onChange={(e) => setLevel(e.target.value as Level | "")}>
          <option value="">Choose…</option>
          <option value="secondary">Secondary</option>
          <option value="undergraduate">Undergraduate</option>
          <option value="postgraduate">Postgraduate</option>
        </SelectField>
        <TextField label="Year of study" value={year} onChange={(e) => setYear(e.target.value)} placeholder="e.g. 400 level" />
      </div>
      <Button type="submit" block>
        Save changes
      </Button>
    </form>
  );
}
