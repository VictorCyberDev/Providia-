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
import { GoogleButton, GoogleChooser } from "../Google";
import { setDraft } from "../signupDraft";

/** 2.1 / 2.2 / 2.6 — country first, then Google or email with equal weight. */
export function SignupStart() {
  const router = useRouter();
  const params = useSearchParams();
  const country = useSignupCountry();
  const [sheet, setSheet] = useState(false);
  const [google, setGoogle] = useState(params.get("chooser") === "1");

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
          <GoogleButton onClick={() => setGoogle(true)} />
          <OrDivider />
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
          <p className="text-center text-[13px] leading-[18px]">
            <Link href="/demo?seed=chidera&go=/app" className="text-ink-3 underline underline-offset-2 hover:text-ink">
              Demo: explore as Chidera (sample)
            </Link>
          </p>
        </>
      }
    >
      <CountryChip status={country.status} code={country.code} source={country.source} onChange={() => setSheet(true)} />
      <CountrySheet open={sheet} onClose={() => setSheet(false)} value={country.code} failed={country.status === "failed"} onPick={(c) => country.set(c.code)} />
      <GoogleChooser open={google} onClose={() => setGoogle(false)} />
    </AuthPage>
  );
}
