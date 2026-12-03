"use client";
import { referrerFromCookie, rememberReferrer } from "@/lib/referrals";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { haptic } from "@/lib/haptics";
import { getState } from "@/lib/store";
import { AuthPage, OrDivider } from "../AuthPage";
import { CountryChip, CountrySheet, useSignupCountry } from "../Country";
import { GOOGLE_ON, GoogleButton, GoogleChooser } from "../Google";
import { setDraft } from "../signupDraft";

/** 2.1 / 2.2 / 2.6 — country first, then Google or email with equal weight. */
export function SignupStart() {
  const router = useRouter();
  const params = useSearchParams();
  const country = useSignupCountry();
  const [sheet, setSheet] = useState(false);
  const [google, setGoogle] = useState(false);

  // An old chooser deep link can prompt for country, but never starts OAuth.
  const [dismissedSuggestion, setDismissedSuggestion] = useState(false);
  const countryConfirmed = Boolean(country.code) && country.source === "manual";
  const promptForCountry = params.get("chooser") === "1" && !countryConfirmed && !dismissedSuggestion;
  const closeSheet = () => {
    setSheet(false);
    setDismissedSuggestion(true);
  };

  // Already signed in? Nothing to create. Otherwise remember who invited you (referral programme).
  useEffect(() => {
    rememberReferrer(params.get("ref") ?? referrerFromCookie());
    const s = getState();
    if (s.user) router.replace(s.profile.onboarded ? "/app" : "/onboarding");
  }, [router, params]);

  return (
    <AuthPage
      back="/"
      mark
      title="Create your account"
      subtitle={country.status === "detecting" ? "Takes about a minute." : "Takes about a minute. We’ll only ask what we need right now."}
      footer={
        <>
          {country.code && country.source === "manual" ? (
            <GoogleButton onClick={() => setGoogle(true)} />
          ) : (
            GOOGLE_ON && (
              <Button
                variant="secondary"
                block
                data-testid="google-country-first"
                onClick={() => setSheet(true)}
              >
                Confirm your country to continue with Google
              </Button>
            )
          )}
          {GOOGLE_ON && <OrDivider />}
          <Button
            variant="secondary"
            block
            icon={<Mail strokeWidth={1.8} />}
            data-testid="email-continue"
            onClick={() => {
              haptic("tap");
              setDraft({ method: "email" });
              router.push("/signup/email");
            }}
          >
            Continue with email
          </Button>
          <p className="mt-1.5 text-center text-[13px] leading-[18px] text-ink-3">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
              Log in
            </Link>
          </p>
        </>
      }
    >
      <div data-testid="signup-country-first" className="rounded-lg border border-line bg-accent-soft p-4 sm:p-5">
        <CountryChip status={country.status} code={country.code} source={country.source} onChange={() => setSheet(true)} />
        <p className="mt-2 text-[13px] leading-[18px] text-ink-3">
          Required for signup: confirm your country of residence or study, even if we suggested one. You can choose another country. Nationality is separate.
        </p>
      </div>
      <CountrySheet open={sheet || promptForCountry} onClose={closeSheet} value={country.code} failed={country.status === "failed"} onPick={(c) => country.set(c.code)} />
      <GoogleChooser open={google && country.source === "manual" && !!country.code} onClose={() => setGoogle(false)} />
    </AuthPage>
  );
}
