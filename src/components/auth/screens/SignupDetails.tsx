"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { haptic } from "@/lib/haptics";
import { hashPassword } from "@/lib/store";
import { services } from "@/services";
import { AuthPage } from "../AuthPage";
import { CountryChip, CountrySheet, useSignupCountry } from "../Country";
import { EmailField, PasswordField, PhoneField, WhyWeAskSheet } from "../Fields";
import { getDraft, setDraft } from "../signupDraft";
import { emailSchema, emailTypo, formatPhoneInput, MIN_STRENGTH, nameSchema, nationalOf, passwordStrength, phoneError, toE164 } from "../validation";

/** 2.3 / 2.5 — email path details. Split from the checks so each screen fits one thumb-scroll (n9). */
export function SignupDetails() {
  const router = useRouter();
  const country = useSignupCountry();
  const initial = getDraft();
  const [name, setName] = useState(initial.fullName);
  const [email, setEmail] = useState(initial.method === "email" ? initial.email : "");
  const [phone, setPhone] = useState(() => nationalOf(initial.phone, initial.country));
  const [pw, setPw] = useState("");
  const [tried, setTried] = useState(false);
  const [exists, setExists] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [why, setWhy] = useState(false);

  const errors = useMemo(() => {
    const n = nameSchema.safeParse(name);
    const e = emailSchema.safeParse(email);
    const s = passwordStrength(pw, [name, email.split("@")[0] ?? ""]);
    return {
      name: n.success ? null : (n.error.issues[0]?.message ?? null),
      email: e.success ? null : (e.error.issues[0]?.message ?? null),
      phone: phoneError(phone, country.code),
      country: country.confirmed ? null : "Confirm or choose your country before continuing.",
      password: !pw ? "Choose a password. You’ll use it to log in." : s.score < MIN_STRENGTH ? (s.advice ?? "Try a longer password.") : null,
    };
  }, [name, email, phone, pw, country.code, country.confirmed]);

  // Disposable inbox is shown as soon as it's typed (2.5), other errors after the first tap on Continue.
  const show = (k: keyof typeof errors) => (tried ? errors[k] : null);
  const emailErr = exists ? "exists" : tried ? errors.email : errors.email?.startsWith("That looks like a temporary inbox") ? errors.email : null;
  const typo = emailTypo(email);

  async function submit() {
    setTried(true);
    if (Object.values(errors).some(Boolean)) {
      haptic("error");
      const first = document.querySelector<HTMLElement>('[aria-invalid="true"]');
      (first ?? document.querySelector<HTMLElement>('[data-testid="country-change"]'))?.focus();
      return;
    }
    setBusy(true);
    const method = await services.auth.lookup(email);
    if (method !== "none") {
      setBusy(false);
      setExists(true);
      haptic("warning");
      return;
    }
    setDraft({
      method: "email",
      fullName: name.trim(),
      email: email.trim().toLowerCase(),
      phone: toE164(phone, country.code) ?? "",
      passwordHash: await hashPassword(pw),
    });
    router.push("/signup/checks");
  }

  return (
    <AuthPage
      back="/signup"
      title="Sign up with email"
      footer={
        <Button block loading={busy} onClick={() => void submit()} data-testid="details-continue">
          Continue
        </Button>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <CountryChip status={country.status} code={country.code} source={country.source} confirmed={country.confirmed} onChange={() => setSheet(true)} onConfirm={country.confirm} />
        {tried && errors.country && <p role="alert" className="-mt-3 text-[13px] leading-[18px] text-danger">{errors.country}</p>}
        <TextField label="Full name" name="name" autoComplete="name" autoCapitalize="words" value={name} onChange={(e) => setName(e.target.value)} error={show("name")} />
        <EmailField
          value={email}
          onChange={(v) => {
            setEmail(v);
            setExists(false);
          }}
          error={emailErr === "exists" ? null : emailErr}
          okHint={!errors.email && !typo && email ? "Looks good. We’ll send your code here." : undefined}
        />
        {exists && (
          <p role="alert" className="-mt-3 rounded-sm bg-info-soft px-3 py-2.5 text-[13px] leading-[18px] text-ink-2">
            There’s already a Providia account for this email.{" "}
            <Link href={`/login/password?email=${encodeURIComponent(email.trim().toLowerCase())}`} className="font-semibold text-accent-soft-ink underline underline-offset-2">
              Log in instead
            </Link>
          </p>
        )}
        <PhoneField value={phone} onChange={(v) => setPhone(formatPhoneInput(v, country.code))} country={country.code} onPickCountry={() => setSheet(true)} error={show("phone")} onWhy={() => setWhy(true)} />
        <PasswordField value={pw} onChange={setPw} meter personal={[name, email.split("@")[0] ?? ""]} error={show("password")} />
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
      <CountrySheet open={sheet} onClose={() => setSheet(false)} value={country.code} failed={country.status === "failed"} onPick={(c) => country.set(c.code)} />
      <WhyWeAskSheet open={why} onClose={() => setWhy(false)} />
    </AuthPage>
  );
}
