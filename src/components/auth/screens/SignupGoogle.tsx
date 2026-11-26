"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { haptic } from "@/lib/haptics";
import { supabase } from "@/lib/supabase/client";
import { AuthPage } from "../AuthPage";
import { CountryChip, CountrySheet, useSignupCountry } from "../Country";
import { LockedField, PhoneField, WhyWeAskSheet } from "../Fields";
import { LevelPicker, OptionalChoicesBox, RequiredChecks } from "../ProfileChecks";
import { afterSignupHref, completeSignup } from "../session";
import { clearDraft, emptyDraft, getDraft, setDraft, useDraft } from "../signupDraft";
import { formatPhoneInput, nationalOf, phoneError, toE164 } from "../validation";

/** Resumable OAuth completion: no user may skip the country/Terms gate. */
export function SignupGoogle() {
  const router = useRouter();
  const country = useSignupCountry();
  const d = useDraft();
  const [checking, setChecking] = useState(true);
  const [phone, setPhone] = useState(() => nationalOf(getDraft().phone, getDraft().country));
  const [level, setLevel] = useState(d.level);
  const [isAdult, setAdult] = useState(d.isAdult);
  const [terms, setTerms] = useState(d.terms);
  const [optional, setOptional] = useState(d.optional);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [why, setWhy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const sb = supabase();
      if (!sb) {
        if (!getDraft().googleVerified) router.replace("/signup");
        else if (alive) setChecking(false);
        return;
      }
      // Do not trust googleVerified from sessionStorage as proof of identity.
      const { data, error } = await sb.auth.getUser();
      if (!alive) return;
      const u = data.user;
      if (error || !u?.email) {
        router.replace("/login");
        return;
      }
      const providers = u.app_metadata?.providers ?? [];
      const isGoogle = u.app_metadata?.provider === "google" || providers.includes("google");
      const previous = getDraft();
      const sameUser = previous.email.trim().toLowerCase() === u.email.toLowerCase();
      // OAuth, OTP and reload may all arrive without a local draft. Never
      // inherit someone else's previously accepted Terms/marketing choices.
      setDraft({
        method: isGoogle ? "google" : "email",
        email: u.email.toLowerCase(),
        fullName: String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? previous.fullName),
        country: sameUser ? previous.country : "",
        countrySource: sameUser ? previous.countrySource : "manual",
        phone: sameUser ? previous.phone : "",
        googleVerified: isGoogle,
        terms: sameUser ? previous.terms : false,
        optional: sameUser ? previous.optional : emptyDraft.optional,
        passwordHash: null,
      });
      setChecking(false);
    })();
    return () => { alive = false; };
  }, [router]);

  const phoneErr = useMemo(() => phoneError(phone, country.code), [phone, country.code]);

  async function submit() {
    setTried(true);
    setProblem(null);
    if (!country.code || country.source !== "manual") {
      setSheet(true);
      haptic("error");
      return;
    }
    if (phoneErr || !terms || (d.method === "google" && !d.googleVerified) || checking) {
      haptic("error");
      return;
    }
    setBusy(true);
    const draft = {
      ...getDraft(), method: "google" as const,
      phone: toE164(phone, country.code) ?? "", level, isAdult,
      terms, optional, passwordHash: null,
    };
    setDraft(draft);
    try {
      await completeSignup(draft);
      clearDraft();
      haptic("success");
      router.push(afterSignupHref(isAdult));
    } catch {
      setProblem("Your account is verified, but signup could not be saved. Your choices are preserved. Retry when connected.");
      haptic("error");
    } finally {
      setBusy(false);
    }
  }

  if (checking || !d.email || (d.method === "google" && !d.googleVerified)) return (
    <AuthPage title="Checking your verified account" back="/signup">
      <p role="status" className="text-ink-3">Restoring your verified sign-in…</p>
    </AuthPage>
  );

  return (
    <AuthPage
      back="/signup"
      title="Finish your profile"
      subtitle="Your sign-in is verified. Confirm your residence or study country and choose your privacy preferences."
      footer={<Button block loading={busy} onClick={() => void submit()} data-testid="google-finish">Finish signup</Button>}
    >
      <LockedField label="Full name" value={d.fullName} />
      <LockedField label="Email" value={d.email} note="Verified by your sign-in provider." />
      <PhoneField value={phone} onChange={(v) => setPhone(formatPhoneInput(v, country.code))} country={country.code} onPickCountry={() => setSheet(true)} error={tried ? phoneErr : null} onWhy={() => setWhy(true)} />
      <div className="flex flex-col gap-2" data-testid="google-country-confirmation">
        <span className="text-sm font-[560] text-ink-2">Country of residence or study (required)</span>
        <CountryChip status={country.status} code={country.code} source={country.source} onChange={() => setSheet(true)} />
        <p className="text-[13px] text-ink-3">A detected country is only a suggestion. Choose or confirm yours; nationality is separate.</p>
        {tried && (!country.code || country.source !== "manual") && <p role="alert" className="text-[13px] text-danger">Confirm your country to finish.</p>}
      </div>
      <LevelPicker value={level} onChange={setLevel} />
      <RequiredChecks isAdult={isAdult} onAdult={setAdult} terms={terms} onTerms={setTerms} termsError={tried && !terms} />
      <OptionalChoicesBox value={optional} onChange={setOptional} isAdult={isAdult} />
      {problem && <p role="alert" className="rounded-md bg-danger-soft p-3 text-danger">{problem}</p>}
      <CountrySheet open={sheet} onClose={() => setSheet(false)} value={country.code} failed={country.status === "failed"} onPick={(c) => country.set(c.code)} />
      <WhyWeAskSheet open={why} onClose={() => setWhy(false)} />
    </AuthPage>
  );
}
