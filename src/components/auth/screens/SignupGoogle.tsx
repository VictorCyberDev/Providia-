"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { haptic } from "@/lib/haptics";
import { AuthPage } from "../AuthPage";
import { CountryChip, CountrySheet, useSignupCountry } from "../Country";
import { LockedField, PhoneField, WhyWeAskSheet } from "../Fields";
import { LevelPicker, OptionalChoicesBox, RequiredChecks } from "../ProfileChecks";
import { afterSignupHref, completeSignup } from "../session";
import { clearDraft, getDraft, setDraft } from "../signupDraft";
import { formatPhoneInput, nationalOf, phoneError, toE164 } from "../validation";

/** 2.7 — Google path: name and email are locked (verified by Google, no code needed). */
export function SignupGoogle() {
  const router = useRouter();
  const country = useSignupCountry();
  const [d] = useState(getDraft);
  const [phone, setPhone] = useState(() => nationalOf(d.phone, d.phoneCountry || d.country));
  const [level, setLevel] = useState(d.level);
  const [isAdult, setAdult] = useState(d.isAdult);
  const [terms, setTerms] = useState(d.terms);
  const [optional, setOptional] = useState(d.optional);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [why, setWhy] = useState(false);

  useEffect(() => {
    if (!d.googleVerified || !d.email) router.replace("/signup?chooser=1");
  }, [d, router]);

  const phoneErr = useMemo(() => phoneError(phone, country.code), [phone, country.code]);

  async function submit() {
    setTried(true);
    if (phoneErr || !terms) {
      haptic("error");
      return;
    }
    setBusy(true);
    const draft = { ...getDraft(), method: "google" as const, phone: toE164(phone, country.code) ?? "", level, isAdult, terms, optional, passwordHash: null };
    setDraft(draft);
    await completeSignup(draft);
    clearDraft();
    haptic("success");
    router.push(afterSignupHref(isAdult));
  }

  if (!d.email) return null;

  return (
    <AuthPage
      back="/signup"
      title="Finish your profile"
      subtitle="Google gave us your name and email. We just need a few more things."
      footer={
        <Button block loading={busy} onClick={() => void submit()} data-testid="google-finish">
          Continue
        </Button>
      }
    >
      <LockedField label="Full name" value={d.fullName} />
      <LockedField label="Email" value={d.email} note="Verified by Google. No code needed." />
      <PhoneField value={phone} onChange={(v) => setPhone(formatPhoneInput(v, country.code))} country={country.code} onPickCountry={() => setSheet(true)} error={tried ? phoneErr : null} onWhy={() => setWhy(true)} />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-[560] text-ink-2">Country</span>
        <CountryChip status={country.status} code={country.code} source={country.source} onChange={() => setSheet(true)} />
      </div>
      <LevelPicker value={level} onChange={setLevel} />
      <RequiredChecks isAdult={isAdult} onAdult={setAdult} terms={terms} onTerms={setTerms} termsError={tried && !terms} />
      <OptionalChoicesBox value={optional} onChange={setOptional} isAdult={isAdult} />
      <CountrySheet open={sheet} onClose={() => setSheet(false)} value={country.code} failed={country.status === "failed"} onPick={(c) => country.set(c.code)} />
      <WhyWeAskSheet open={why} onClose={() => setWhy(false)} />
    </AuthPage>
  );
}
