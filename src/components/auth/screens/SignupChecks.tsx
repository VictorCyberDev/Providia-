"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { haptic } from "@/lib/haptics";
import { AuthPage } from "../AuthPage";
import { LevelPicker, OptionalChoicesBox, RequiredChecks } from "../ProfileChecks";
import { getDraft, setDraft } from "../signupDraft";

/** 2.4 — level, age, consent. Only Terms is required; optional choices are collapsed and off. */
export function SignupChecks() {
  const router = useRouter();
  const d = getDraft();
  const [level, setLevel] = useState(d.level);
  const [isAdult, setAdult] = useState(d.isAdult);
  const [terms, setTerms] = useState(d.terms);
  const [optional, setOptional] = useState(d.optional);
  const [tried, setTried] = useState(false);

  // Came here without details (reload in a new tab)? Start again.
  useEffect(() => {
    if (!getDraft().email || !getDraft().passwordHash) router.replace("/signup/email");
  }, [router]);

  function submit() {
    setTried(true);
    setDraft({ level, isAdult, terms, optional });
    const d = getDraft();
    if (!d.country || d.countrySource !== "manual") {
      haptic("error");
      router.push("/signup/email");
      return;
    }
    if (!terms) {
      haptic("error");
      return;
    }
    router.push("/verify");
  }

  return (
    <AuthPage
      back="/signup/email"
      title="Two quick checks"
      subtitle="Almost done."
      footer={
        <Button block onClick={submit} data-testid="create-account">
          Create account
        </Button>
      }
    >
      <LevelPicker value={level} onChange={setLevel} />
      <RequiredChecks isAdult={isAdult} onAdult={setAdult} terms={terms} onTerms={setTerms} termsError={tried && !terms} />
      <OptionalChoicesBox value={optional} onChange={setOptional} isAdult={isAdult} />
    </AuthPage>
  );
}
