"use client";
import { useMemo, useRef, useState } from "react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { PhoneField } from "@/components/auth/Fields";
import { allCountries } from "@/components/auth/countries";
import { formatPhoneInput, nationalOf, phoneError, toE164 } from "@/components/auth/validation";
import { toast } from "@/components/ui/Toast";
import { systemsAvailableForStudyCountry } from "@/domain/localization/education";
import { localizedProfile } from "@/domain/localization/profile";
import { getState, setState, type Level } from "@/lib/store";

/**
 * Edit explicit profile context. Study country, citizenship, residence and phone calling code are separate facts.
 * No missing value defaults to Nigeria (or any other market), and country never chooses an education system for the user.
 */
export function EditProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Edit profile" description="Change the context Providia uses. Your email is in Security.">
      {open && <Form onDone={onClose} />}
    </Sheet>
  );
}

function Form({ onDone }: { onDone: () => void }) {
  const s = getState();
  const existing = localizedProfile(s.profile);
  const countries = useMemo(() => allCountries(), []);
  const [name, setName] = useState(s.user?.fullName ?? "");
  const [studyCountry, setStudyCountry] = useState(existing.studyCountry ?? (s.profile.countrySource === "manual" ? s.profile.country : ""));
  const [educationSystemId, setEducationSystemId] = useState(existing.educationSystemId ?? "");
  const [citizenship, setCitizenship] = useState(existing.citizenships?.[0] ?? "");
  const [legalResidence, setLegalResidence] = useState(existing.legalResidences?.[0] ?? "");
  const initialPhoneCountry = existing.studyCountry ?? (s.profile.countrySource === "manual" ? s.profile.country : "");
  const [phoneCountry, setPhoneCountry] = useState(initialPhoneCountry);
  const [phone, setPhone] = useState(initialPhoneCountry ? nationalOf(s.profile.phone, initialPhoneCountry) : s.profile.phone.replace(/^\+/, ""));
  const [course, setCourse] = useState(s.profile.course);
  const [level, setLevel] = useState<Level | "">(s.profile.level);
  const [year, setYear] = useState(s.profile.yearOfStudy);
  const [why, setWhy] = useState(false);
  const phoneCountryRef = useRef<HTMLSelectElement>(null);
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});

  const educationSystems = useMemo(() => systemsAvailableForStudyCountry(studyCountry || undefined), [studyCountry]);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = "Add your name as it appears on your documents.";
    if (!phoneCountry) next.phone = "Choose the calling code for this phone number.";
    else {
      const pErr = phoneError(phone, phoneCountry);
      if (pErr) next.phone = pErr;
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    const selectedSystem = educationSystems.some((system) => system.id === educationSystemId) ? educationSystemId : "";
    setState((st) => ({
      ...st,
      user: st.user ? { ...st.user, fullName: name.trim() } : st.user,
      profile: {
        ...st.profile,
        // Legacy compatibility only: this mirrors an explicitly supplied study country, never IP identity.
        country: studyCountry,
        countrySource: "manual",
        phone: toE164(phone, phoneCountry) ?? st.profile.phone,
        course: course.trim(),
        level,
        yearOfStudy: year.trim(),
        studyCountry: studyCountry || undefined,
        educationSystemId: selectedSystem || undefined,
        citizenships: citizenship ? [citizenship] : [],
        legalResidences: legalResidence ? [legalResidence] : [],
      },
    }));
    toast("Profile saved");
    onDone();
  };

  const countryOptions = (includeWorldwide = false) => (
    <>
      <option value="">{includeWorldwide ? "Worldwide / not specified" : "Choose…"}</option>
      {countries.map((country) => (
        <option key={country.code} value={country.code}>{country.name}</option>
      ))}
    </>
  );

  return (
    <form onSubmit={save} className="space-y-5 pt-2" noValidate>
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" error={errors.name} data-autofocus />

      <SelectField
        label="Where do you currently study?"
        value={studyCountry}
        onChange={(e) => {
          const next = e.target.value;
          setStudyCountry(next);
          if (!systemsAvailableForStudyCountry(next || undefined).some((system) => system.id === educationSystemId)) setEducationSystemId("");
        }}
        hint="Study location helps with terminology and browsing. It is not treated as citizenship or residence."
      >
        {countryOptions(true)}
      </SelectField>

      <SelectField
        label="Education system / qualification family"
        value={educationSystemId}
        onChange={(e) => setEducationSystemId(e.target.value)}
        hint="Choose the system you actually use. Your country does not choose this for you."
      >
        <option value="">Not specified</option>
        {educationSystems.map((system) => <option key={system.id} value={system.id}>{system.label}</option>)}
      </SelectField>

      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField label="Citizenship" value={citizenship} onChange={(e) => setCitizenship(e.target.value)} hint="Optional until an opportunity needs it.">
          {countryOptions(false)}
        </SelectField>
        <SelectField label="Legal residence" value={legalResidence} onChange={(e) => setLegalResidence(e.target.value)} hint="Optional and separate from citizenship.">
          {countryOptions(false)}
        </SelectField>
      </div>

      <div className="space-y-2">
        <SelectField ref={phoneCountryRef} label="Phone calling code" value={phoneCountry} onChange={(e) => setPhoneCountry(e.target.value)} hint="Used only to interpret the phone number below.">
          {countryOptions(false)}
        </SelectField>
        <PhoneField
          value={phone}
          onChange={(v) => setPhone(formatPhoneInput(v, phoneCountry))}
          country={phoneCountry}
          onPickCountry={() => phoneCountryRef.current?.focus()}
          error={errors.phone}
          onWhy={() => setWhy((v) => !v)}
        />
        {why && (
          <p className="rounded-[14px] bg-surface-2 px-3.5 py-3 text-sm leading-5 text-ink-2">
            Scholarship offices sometimes call shortlisted students. We don’t verify the number, never use it to infer nationality or education, never use it to log in, and never send SMS or WhatsApp. Login codes only ever go to your email.
          </p>
        )}
      </div>

      <TextField label="Course / field" value={course} onChange={(e) => setCourse(e.target.value)} placeholder="e.g. Electrical & Electronic Engineering" />
      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField label="Education level" value={level} onChange={(e) => setLevel(e.target.value as Level | "")}>
          <option value="">Choose…</option>
          <option value="secondary">Secondary</option>
          <option value="undergraduate">Undergraduate</option>
          <option value="postgraduate">Postgraduate</option>
        </SelectField>
        <TextField label="Year of study" value={year} onChange={(e) => setYear(e.target.value)} placeholder="e.g. Year 2" />
      </div>
      <Button type="submit" block>Save changes</Button>
    </form>
  );
}
